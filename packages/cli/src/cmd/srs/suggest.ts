import { COMMON_ARGS, defineCliCommand, positional } from '../../lib/command.ts';
import { assertSlug } from '../../lib/util.ts';
import { listTopics, readState } from '../../lib/store.ts';
import { computeMastery, sharedPrefix } from '../../lib/srs-model.ts';
import type { TopicState } from '../../schema/state.ts';

export const USAGE: Record<string, string> = {
  suggest: '<topic>  基于知识图谱的下一步学习建议',
};

export const HELP: Record<string, string> = {
  suggest: `suggest — 基于知识图谱给出下一步学习建议。

产出：
  prerequisiteGaps  前置概念缺失，或仍为 weak / unseen
  nextUp            前置已满足（good / mastered）但自身尚未 mastered
  interleaveTargets 互为链接、均未掌握且名称前缀相似（易混淆）的概念对
  crossTopicLinks   指向其它主题概念的链接

只读，不修改任何文件。`,
};

export const suggestCommand = defineCliCommand({
  name: 'suggest',
  summary: '学习建议',
  usage: USAGE['suggest'] as string,
  help: HELP['suggest'] as string,
  args: { ...COMMON_ARGS, topic: positional('主题 slug') },
  run({ args, workspace }) {
    const slug = assertSlug(args.topic, 'topic');
    const state = readState<TopicState>(workspace, slug);
    const { conceptBadges } = computeMastery(state);
    const concepts = Object.values(state.concepts);

    const prerequisiteGaps: unknown[] = [];
    for (const concept of concepts) {
      for (const prereq of concept.prereq) {
        const badge = conceptBadges[prereq];
        if (badge === undefined || badge === 'weak' || badge === 'unseen') {
          prerequisiteGaps.push({
            concept: concept.id,
            missingPrereq: prereq,
            reason: `prerequisite ${prereq} is ${badge ?? 'missing'}`,
          });
        }
      }
    }

    const nextUp: unknown[] = [];
    for (const concept of concepts) {
      const own = conceptBadges[concept.id];
      if (own === 'mastered') continue;
      const ready = concept.prereq.every(
        (prereq) => conceptBadges[prereq] === 'good' || conceptBadges[prereq] === 'mastered',
      );
      if (ready) {
        nextUp.push({
          concept: concept.id,
          reason: concept.prereq.length
            ? 'prerequisites met, not yet mastered'
            : 'no prerequisites, not yet mastered',
          mastery: own,
        });
      }
    }

    const linksOf = new Map<string, Set<string>>(concepts.map((concept) => [concept.id, new Set(concept.links)]));
    const interleaveTargets: unknown[] = [];
    const seen = new Set<string>();
    for (const concept of concepts) {
      for (const targetId of concept.links) {
        const target = state.concepts[targetId];
        if (!target || !linksOf.get(targetId)?.has(concept.id)) continue;
        const key = [concept.id, targetId].sort().join('|');
        if (seen.has(key)) continue;
        seen.add(key);
        if (conceptBadges[concept.id] === 'mastered' || conceptBadges[targetId] === 'mastered') continue;
        if (sharedPrefix(concept.name, target.name).length >= 2) {
          interleaveTargets.push({
            a: concept.id,
            b: targetId,
            reason: 'both weak, likely confusable',
            sharedPrefix: true,
          });
        }
      }
    }

    const otherStates = new Map<string, TopicState>();
    for (const other of listTopics(workspace)) {
      if (other !== slug) otherStates.set(other, readState<TopicState>(workspace, other));
    }

    const crossTopicLinks: unknown[] = [];
    for (const concept of concepts) {
      for (const link of concept.links) {
        let topic: string | null = null;
        let linkedConcept = link;
        if (link.includes(':') || link.includes('/')) {
          const parts = link.split(/[:/]/);
          topic = parts[0] ?? null;
          linkedConcept = parts[1] ?? link;
        } else if (!state.concepts[link]) {
          for (const [otherSlug, otherState] of otherStates) {
            if (otherState.concepts[link]) {
              topic = otherSlug;
              linkedConcept = link;
              break;
            }
          }
        }
        if (topic) {
          crossTopicLinks.push({
            concept: concept.id,
            linkedConcept,
            topic,
            reason: `cross-topic reference to ${topic}`,
          });
        }
      }
    }

    return { topic: slug, prerequisiteGaps, nextUp, interleaveTargets, crossTopicLinks };
  },
});
