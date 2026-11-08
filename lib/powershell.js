'use strict';

const { spawn } = require('child_process');
const path = require('path');

const BASE_ARGS = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass'];

function nativePath(name) {
  return path
    .join(__dirname, '..', 'native', name)
    .replace(`${path.sep}app.asar${path.sep}`, `${path.sep}app.asar.unpacked${path.sep}`);
}

function spawnScript(name, args) {
  return spawn('powershell.exe', [...BASE_ARGS, '-File', nativePath(name), ...args], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function runScript(name, args, timeout) {
  return new Promise((resolve) => {
    let output = '';
    let settled = false;
    const child = spawnScript(name, args);

    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };

    const timer = setTimeout(() => {
      child.kill();
      finish('error');
    }, timeout);

    child.stdout.on('data', (chunk) => {
      output += chunk;
    });
    child.stderr.on('data', () => {});
    child.on('error', () => finish('error'));
    child.on('close', () => {
      const last = output.trim().split(/\r?\n/).pop();
      finish((last || 'error').trim());
    });
  });
}

function runStreaming(name, args, timeout, onLine) {
  return new Promise((resolve) => {
    let buffer = '';
    let last = 'error';
    let settled = false;
    const child = spawnScript(name, args);

    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(last);
    };

    const timer = setTimeout(() => {
      child.kill();
      finish();
    }, timeout);

    const consume = (line) => {
      const value = line.trim();
      if (!value) return;
      last = value;
      onLine(value);
    };

    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      let index;
      while ((index = buffer.indexOf('\n')) !== -1) {
        consume(buffer.slice(0, index));
        buffer = buffer.slice(index + 1);
      }
    });
    child.stderr.on('data', () => {});
    child.on('error', finish);
    child.on('close', () => {
      consume(buffer);
      finish();
    });
  });
}

module.exports = { nativePath, runScript, runStreaming, BASE_ARGS };
