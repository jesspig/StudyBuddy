import { describe, expect, test } from 'bun:test';
import { parseFrontmatter, serializeFrontmatter } from '../src/lib/frontmatter.ts';
import { CliError, EXIT } from '../src/lib/exit.ts';

/**
 * frontmatter 解析的三类新用例（T-02 步骤 5）。
 *
 * 旧的手写解析器只认 `key: value` 与行内 `[a, b]`，块数组会被解析成 null 而不报错——
 * 这正是「静默降级」的典型：数据丢了，但没有任何地方会叫。
 * 换成真正的 YAML 解析器后，支持与报错都要能被证明。
 */

describe('frontmatter 解析', () => {
  test('块数组被解析成数组', () => {
    const text = [
      '---',
      'title: 缓存穿透',
      'sources:',
      '  - RFC 9111',
      '  - 小林coding',
      '---',
      '',
      '正文。',
    ].join('\n');

    const parsed = parseFrontmatter(text);

    expect(parsed.hasFrontmatter).toBe(true);
    expect(parsed.data['title']).toBe('缓存穿透');
    expect(parsed.data['sources']).toEqual(['RFC 9111', '小林coding']);
    expect(parsed.body.trim()).toBe('正文。');
  });

  test('嵌套对象与多行值被正确解析', () => {
    const text = [
      '---',
      'title: 索引',
      'learning:',
      '  mastery: 62',
      '  badge: fair',
      'description: >-',
      '  第一行',
      '  第二行',
      '---',
    ].join('\n');

    const parsed = parseFrontmatter(text);

    expect(parsed.data['learning']).toEqual({ mastery: 62, badge: 'fair' });
    expect(String(parsed.data['description'])).toContain('第一行');
    expect(String(parsed.data['description'])).toContain('第二行');
  });

  test('非法 YAML 报错而不是返回空对象', () => {
    const text = ['---', 'title: [未闭合', '---', ''].join('\n');

    expect(() => parseFrontmatter(text, 'broken.md')).toThrow(CliError);
    try {
      parseFrontmatter(text, 'broken.md');
    } catch (error) {
      expect((error as CliError).code).toBe(EXIT.DATA);
      expect((error as CliError).message).toContain('broken.md');
    }
  });

  test('没有 frontmatter 时整篇都是正文', () => {
    const parsed = parseFrontmatter('# 标题\n\n正文');
    expect(parsed.hasFrontmatter).toBe(false);
    expect(parsed.data).toEqual({});
    expect(parsed.body).toBe('# 标题\n\n正文');
  });

  test('序列化后可原样读回', () => {
    const data = {
      title: '缓存穿透',
      type: 'Concept Note',
      sources: ['RFC 9111', '小林coding'],
      tags: ['缓存', 'redis'],
      concept: 'cache-penetration',
    };

    const parsed = parseFrontmatter(`${serializeFrontmatter(data)}\n正文`);

    expect(parsed.data['title']).toBe('缓存穿透');
    expect(parsed.data['sources']).toEqual(['RFC 9111', '小林coding']);
    expect(parsed.data['tags']).toEqual(['缓存', 'redis']);
    expect(parsed.data['concept']).toBe('cache-penetration');
  });
});
