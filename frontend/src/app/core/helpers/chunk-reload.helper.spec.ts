import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {chunkAwareErrorHandler, loadChunk} from './chunk-reload.helper';

const CHUNK_ERROR = new TypeError('Failed to fetch dynamically imported module: https://x/chunk-AB12.js');

describe('chunk-reload', () => {
  let reload: ReturnType<typeof vi.fn>;
  const original = window.location;

  beforeEach(() => {
    sessionStorage.clear();
    reload = vi.fn();
    Object.defineProperty(window, 'location', {configurable: true, value: {...original, reload}});
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', {configurable: true, value: original});
  });

  it('loadChunk: chunk mancante = ricarica e nessun errore propagato', async () => {
    let settled = false;
    loadChunk(() => Promise.reject(CHUNK_ERROR)).then(() => (settled = true), () => (settled = true));
    await new Promise(r => setTimeout(r, 0));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(settled).toBe(false);
  });

  it('loadChunk: altri errori passano', async () => {
    await expect(loadChunk(() => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    expect(reload).not.toHaveBeenCalled();
  });

  it('loadChunk: secondo errore entro un minuto non ricarica di nuovo e propaga', async () => {
    void loadChunk(() => Promise.reject(CHUNK_ERROR));
    await new Promise(r => setTimeout(r, 0));
    await expect(loadChunk(() => Promise.reject(CHUNK_ERROR))).rejects.toBe(CHUNK_ERROR);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('ErrorHandler: chunk mancante (anche come rejection) ricarica senza segnalare', () => {
    const inner = {handleError: vi.fn()};
    chunkAwareErrorHandler(inner).handleError({rejection: CHUNK_ERROR});
    expect(reload).toHaveBeenCalledTimes(1);
    expect(inner.handleError).not.toHaveBeenCalled();
    const other = new Error('altro');
    chunkAwareErrorHandler(inner).handleError(other);
    expect(inner.handleError).toHaveBeenCalledWith(other);
  });
});
