import { defineCommand, type CommandDef } from 'citty';
import { notImplemented } from './not-implemented.ts';

/**
 * 一个域的声明式定义。
 *
 * 域文件只写「我叫什么、我有哪些指令」，装配成 citty 命令的事交给这里。
 * 这样做的好处是 T-03 迁移时只需把占位换成实现，不用重排命令面；
 * 代价是域文件在 T-01 阶段信息量很低——这是骨架期应有的样子。
 */
export interface DomainSpec {
  /** 域名，必须与 IF-01 的域列表一致 */
  name: string;
  /** 一句话说明，进入 `learn-note --help` */
  description: string;
  /** 指令名，顺序即 `learn-note DOMAIN --help` 的展示顺序 */
  commands: readonly string[];
}

/**
 * 装配完成的域。
 *
 * 刻意把 `commands`（指令名到命令定义的映射）留在域对象上，而不是运行时去翻
 * citty 的 `subCommands`：那个字段的类型是 `Resolvable`，可能是对象、可能是函数、
 * 也可能是 Promise。入口需要「这条指令存不存在」的判断，不该为此去理解库的内部约定。
 */
export interface Domain {
  name: string;
  description: string;
  /** 交给 citty 执行的命令定义 */
  command: CommandDef;
  /** 指令名到命令定义的映射，用于未知指令拦截与 `--help` 定位 */
  commands: Record<string, CommandDef>;
}

/** 把域声明装配成 citty 命令，所有指令先挂占位实现。 */
export function buildDomain(spec: DomainSpec): Domain {
  const commands: Record<string, CommandDef> = {};

  for (const command of spec.commands) {
    commands[command] = notImplemented(spec.name, command);
  }

  return {
    name: spec.name,
    description: spec.description,
    command: defineCommand({
      meta: { name: spec.name, description: spec.description },
      subCommands: commands,
    }),
    commands,
  };
}
