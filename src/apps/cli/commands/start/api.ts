process.env['NODE_CONFIG_DIR'] = `${__dirname}/../../../api/configs`;

import Command from '@cli/internal/base';
import { apiFlags } from '../../internal/flags/start/api.flags';

export default class Api extends Command {
  static readonly description = 'starts the AsyncAPI server API.';

  static readonly flags = apiFlags();

  static readonly args = {};

  async run() {
    const { flags } = await this.parse(Api);

    // The API server (Express, controllers and every service they use) is
    // loaded only when the command runs, not when the module is loaded
    // (asyncapi/cli#2269). NODE_CONFIG_DIR is set above before this happens.
    const { App } = await import('@/apps/api/app');
    const { CONTROLLERS } = await import('@/apps/api');

    const app = new App(
      CONTROLLERS,
      flags.port || 3000, // Default port if not specified
      flags.mode,
    );

    await app.init();
    const { host, port, url } = await app.listen(this.jsonEnabled());

    if (this.jsonEnabled()) {
      this.emitStructuredOutput(this.result('Server started.', {
        event: 'server.started',
        mode: flags.mode,
        host,
        port,
        url,
        pid: process.pid,
        warnings: [],
      }));
    }
  }
}
