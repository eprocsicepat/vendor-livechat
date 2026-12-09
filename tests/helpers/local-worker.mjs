import {registerHooks} from 'node:module';

// Only the unused Durable Object base class is platform-specific in these HTTP tests.
const hooks = registerHooks({resolve(name, context, next) {
  return name === 'cloudflare:workers'
    ? {url: 'data:text/javascript,export class DurableObject {}', shortCircuit: true}
    : next(name, context);
}});
export const {default: worker} = await import('../../worker/index.js');
hooks.deregister();

export function localD1(sql) {
  function prepare(query, values = []) {
    const statement = sql.prepare(query);
    const args = /\?\d/.test(query) ? [Object.fromEntries(values.map((value, i) => [i + 1, value]))] : values;
    function execute() {
      const results = statement.all(...args);
      return {results, meta: {changes: sql.prepare('SELECT changes() AS n').get().n}};
    }
    return {
      bind: (...v) => prepare(query, v),
      first: async () => statement.get(...args) ?? null, all: execute, run: execute,
    };
  }
  return {prepare, batch(statements) {
    sql.exec('BEGIN');
    try {
      const results = statements.map(statement => statement.run());
      sql.exec('COMMIT');
      return results;
    } catch (error) {
      sql.exec('ROLLBACK');
      throw error;
    }
  }};
}
