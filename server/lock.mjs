// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0

export function createLock() {
  const pending = new Map();

  return async function withLocks(keys, action) {
    const previous = keys.map(key => pending.get(key));
    const { promise, resolve } = Promise.withResolvers();
    // Reserve all keys before waiting so requests for overlapping lots cannot deadlock.
    for (const key of keys) pending.set(key, promise);
    try {
      await Promise.all(previous);
      return await action();
    } finally {
      for (const key of keys) {
        if (pending.get(key) === promise) pending.delete(key);
      }
      resolve();
    }
  };
}
