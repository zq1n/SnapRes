'use strict';

const { spawn } = require('child_process');
const os = require('os');
const path = require('path');
const { nativePath, BASE_ARGS } = require('./powershell');

class NativeHost {
  constructor(cacheDir) {
    this.cacheDir = cacheDir;
    this.child = null;
    this.ready = null;
    this.pending = new Map();
    this.nextId = 1;
    this.buffer = '';
    this.closing = false;
  }

  start() {
    if (this.child) return this.ready;

    const child = spawn(
      'powershell.exe',
      [...BASE_ARGS, '-File', nativePath('host.ps1'), '-CacheDir', this.cacheDir],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }
    );
    this.child = child;
    this.buffer = '';

    this.ready = new Promise((resolve, reject) => {
      this.resolveReady = resolve;
      this.rejectReady = reject;
    });
    this.ready.catch(() => {});

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => this.consume(chunk));
    child.stderr.on('data', () => {});
    child.stdin.on('error', () => {});
    child.on('error', () => this.teardown(child));
    child.on('exit', () => this.teardown(child));

    this.readyTimer = setTimeout(() => {
      if (this.child === child) child.kill();
    }, 45000);

    return this.ready;
  }

  consume(chunk) {
    this.buffer += chunk;
    let index;
    while ((index = this.buffer.indexOf('\n')) !== -1) {
      const line = this.buffer.slice(0, index).trim();
      this.buffer = this.buffer.slice(index + 1);
      if (!line) continue;
      let message;
      try {
        message = JSON.parse(line);
      } catch (_) {
        continue;
      }
      if (message.ready) {
        clearTimeout(this.readyTimer);
        this.resolveReady();
        continue;
      }
      const entry = this.pending.get(message.id);
      if (!entry) continue;
      this.pending.delete(message.id);
      clearTimeout(entry.timer);
      if (message.ok) entry.resolve(message.data);
      else entry.reject(new Error('host request failed'));
    }
  }

  teardown(child) {
    if (this.child !== child) return;
    clearTimeout(this.readyTimer);
    this.child = null;
    if (this.rejectReady) this.rejectReady(new Error('host exited'));
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error('host exited'));
    }
    this.pending.clear();
  }

  async request(payload, timeout = 15000, attempt = 0) {
    if (this.closing) throw new Error('host closed');
    try {
      await this.start();
      return await new Promise((resolve, reject) => {
        const id = this.nextId++;
        const timer = setTimeout(() => {
          this.pending.delete(id);
          reject(new Error('host timeout'));
        }, timeout);
        this.pending.set(id, { resolve, reject, timer });
        this.child.stdin.write(JSON.stringify({ id, ...payload }) + '\n');
      });
    } catch (error) {
      if (attempt < 1 && !this.closing) return this.request(payload, timeout, attempt + 1);
      throw error;
    }
  }

  context() {
    return this.request({ op: 'context' });
  }

  apply(width, height, hz = 0) {
    return this.request({ op: 'apply', w: width, h: height, hz }, 20000);
  }

  saveColor() {
    return this.request({ op: 'colorsave' }, 15000);
  }

  restoreColor() {
    return this.request({ op: 'colorrestore' }, 15000);
  }

  stop() {
    this.closing = true;
    const child = this.child;
    if (!child) return;
    try {
      child.stdin.end();
    } catch (_) {}
    setTimeout(() => {
      try {
        child.kill();
      } catch (_) {}
    }, 500).unref();
  }
}

function defaultCacheDir() {
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(base, 'SnapRes', 'cache');
}

module.exports = { NativeHost, defaultCacheDir };
