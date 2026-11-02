import { describe, expect, test } from 'bun:test';
import { DOMAINS } from '../src/cmd/index.ts';
import { COMMAND_SURFACE, DOMAIN_ORDER } from '../src/lib/surface.ts';

/**
 * 命令面清单与真实注册的命令必须一致。
 *
 * 这份清单不只是文档：`lint skills` 用它判断技能里引用的命令是否存在。
 * 一旦它和实现脱节，技能校验就会开始撒谎——「命令存在」的判断变成
 * 「上周存在过」的判断。所以这里逐条核对，不一致直接红。
 */
describe('命令面', () => {
  test('域列表与顺序一致', () => {
    expect(Object.keys(DOMAINS)).toEqual([...DOMAIN_ORDER]);
  });

  test('每个域的指令名完全一致', () => {
    for (const [domain, list] of Object.entries(COMMAND_SURFACE)) {
      const actual = Object.keys(DOMAINS[domain]?.commands ?? {}).sort();
      expect(actual).toEqual([...list].sort());
    }
  });

  test('每个域都提供了 USAGE 与 HELP', async () => {
    for (const domain of DOMAIN_ORDER) {
      const module = (await import(`../src/cmd/${domain}/index.ts`)) as {
        USAGE?: Record<string, string>;
        HELP?: Record<string, string>;
      };
      const missingUsage = (COMMAND_SURFACE[domain] as readonly string[]).filter(
        (name) => !module.USAGE?.[name],
      );
      const missingHelp = (COMMAND_SURFACE[domain] as readonly string[]).filter(
        (name) => !module.HELP?.[name],
      );
      expect({ domain, missingUsage }).toEqual({ domain, missingUsage: [] });
      expect({ domain, missingHelp }).toEqual({ domain, missingHelp: [] });
    }
  });
});
