import { defineCommand, type CommandDef } from 'citty';

/**
 * 一个域的装配结果。
 *
 * `commands` 同时供入口做未知指令拦截与 `--help` 定位——不从 citty 内部翻
 * `subCommands`，是因为那个字段的类型是 Resolvable（可能是函数或 Promise），
 * 入口不该为了一行判断去理解库的内部约定。
 *
 * 指令定义用 `CommandDef<any>`：每条指令的参数表各不相同（ArgsDef 是泛型参数），
 * 而 Domain 只关心「名字 → 可执行定义」这一层。写成 `CommandDef` 会因函数参数的
 * 逆变而拒绝所有具体参数表，这不是类型安全问题，只是把泛型放错了层。
 */
export interface Domain {
  name: string;
  description: string;
  /** 交给 citty 执行的命令定义 */
  command: CommandDef<any>;
  /** 指令名到命令定义的映射 */
  commands: Record<string, CommandDef<any>>;
  /** 指令名到一行用法的映射，供 capabilities 输出 */
  usage: Record<string, string>;
}

export interface DomainInput {
  name: string;
  description: string;
  commands: Record<string, CommandDef<any>>;
  usage: Record<string, string>;
}

export function buildDomain(input: DomainInput): Domain {
  return {
    name: input.name,
    description: input.description,
    command: defineCommand({
      meta: { name: input.name, description: input.description },
      subCommands: input.commands,
    }),
    commands: input.commands,
    usage: input.usage,
  };
}
