/**
 * Generic host-facing Error class for JavaScript consumers.
 * Contract adapted from esptool-js (Apache-2.0), pinned source:
 * https://github.com/espressif/esptool-js/blob/a7d2f6ff48eafa1a51b13986d9ea4a975e565912/src/types/error.ts
 * JavaScript Error inheritance/prototypes belong to the host boundary,
 * not the Blood core's typed errors.
 */
export class ESPError extends Error {
    constructor(message) {
        super(message);
        this.name = new.target.name;
        Object.setPrototypeOf(this, new.target.prototype);
    }
}
