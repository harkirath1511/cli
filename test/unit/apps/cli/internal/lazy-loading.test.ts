import { expect } from 'chai';
import sinon from 'sinon';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import Command from '../../../../../src/apps/cli/internal/base';

/**
 * Regression tests for asyncapi/cli#2269: heavy dependencies must not be loaded
 * merely because a command module is required, and the base command must only
 * parse documents for metrics when metrics are actually delivered.
 */

const repoRoot = path.resolve(__dirname, '../../../../..');

/**
 * Requires the given source modules in a fresh Node.js process and returns
 * which of the given package paths ended up in `require.cache`.
 */
function loadedPackagesAfterRequire(modules: string[], packages: string[]): string[] {
  const script = `
    const path = require('node:path');
    for (const mod of ${JSON.stringify(modules)}) {
      require(path.resolve(${JSON.stringify(repoRoot)}, mod));
    }
    const loaded = ${JSON.stringify(packages)}.filter((pkg) =>
      Object.keys(require.cache).some((file) => file.includes('/node_modules/' + pkg + '/')),
    );
    process.stdout.write(JSON.stringify(loaded));
  `;
  const result = spawnSync(
    process.execPath,
    ['-r', 'ts-node/register/transpile-only', '-r', 'tsconfig-paths/register', '-e', script],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      env: {
        ...process.env,
        TS_NODE_PROJECT: path.join(repoRoot, 'test', 'tsconfig.json'),
      },
    },
  );
  if (result.status !== 0) {
    throw new Error(`Child process failed (${result.status}): ${result.stderr}`);
  }
  return JSON.parse(result.stdout);
}

describe('lazy loading of heavy dependencies (asyncapi/cli#2269)', function (this: Mocha.Suite) {
  // Child processes transpile TypeScript on the fly, which can be slow on CI.
  this.timeout(120000);

  it('does not load @asyncapi/parser when loading lightweight and parser-backed commands', () => {
    const loaded = loadedPackagesAfterRequire(
      [
        'src/apps/cli/internal/base.ts',
        'src/apps/cli/commands/config/index.ts',
        'src/apps/cli/commands/validate.ts',
        'src/apps/cli/commands/convert.ts',
        'src/apps/cli/commands/diff.ts',
      ],
      ['@asyncapi/parser'],
    );
    expect(loaded).to.deep.equal([]);
  });

  it('does not load @asyncapi/generator when loading the fromTemplate command', () => {
    const loaded = loadedPackagesAfterRequire(
      ['src/apps/cli/commands/generate/fromTemplate.ts'],
      ['@asyncapi/generator', '@asyncapi/parser'],
    );
    expect(loaded).to.deep.equal([]);
  });
});

describe('base command metrics parsing', () => {
  afterEach(() => {
    sinon.restore();
  });

  /**
   * Builds a command instance without running oclif's constructor, wiring only
   * the members used by `recordActionFinished`.
   */
  function buildCommand(metricsSinkEnabled: boolean) {
    const command = Object.create(Command.prototype) as any;
    const recorder = {
      recordActionFinished: sinon.stub().resolves(),
      flush: sinon.stub().resolves(),
    };
    command.recorder = Promise.resolve(recorder);
    command.metricsMetadata = {};
    command.metricsSinkEnabled = metricsSinkEnabled;
    const parse = sinon.stub().resolves({ document: undefined });
    const getParser = sinon.stub().resolves({ parse });
    command.getParser = getParser;
    return { command, recorder, getParser, parse };
  }

  it('does not load the parser when metrics are discarded', async () => {
    const { command, recorder, getParser } = buildCommand(false);

    await command.recordActionFinished('validate', {}, 'asyncapi: 3.0.0');

    expect(getParser.called).to.equal(false);
    expect(recorder.recordActionFinished.calledOnce).to.equal(true);
  });

  it('parses the document when metrics are delivered', async () => {
    const { command, recorder, getParser, parse } = buildCommand(true);

    await command.recordActionFinished('validate', {}, 'asyncapi: 3.0.0');

    expect(getParser.calledOnce).to.equal(true);
    expect(parse.calledOnceWith('asyncapi: 3.0.0')).to.equal(true);
    expect(recorder.recordActionFinished.calledOnce).to.equal(true);
  });

  it('reuses a single lazily created parser instance', async () => {
    const command = Object.create(Command.prototype) as any;

    const first = await command.getParser();
    const second = await command.getParser();

    expect(first).to.equal(second);
    expect(first.parse).to.be.a('function');
  });
});
