/**
 * Outcome of validating an AsyncAPI document against the configured fail severity.
 *
 * Lives in its own dependency-free module so commands can compare validation
 * results without loading the heavy validation service (and `@asyncapi/parser`)
 * at module load time (asyncapi/cli#2269). It is re-exported from
 * `@services/validation.service` for backwards compatibility.
 */
// PUBLIC_INTERFACE
export enum ValidationStatus {
  INVALID = 'invalid',
  VALID = 'valid',
}
