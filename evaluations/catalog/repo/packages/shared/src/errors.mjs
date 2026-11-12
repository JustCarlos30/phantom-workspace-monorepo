export class CatalogError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'CatalogError';
    this.code = code;
    this.status = status;
  }
}
