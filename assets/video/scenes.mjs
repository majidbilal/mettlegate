// The how-it-works video, scene by scene. Every claim names the registry functions that prove it;
// test/media.test.mjs refuses a scene whose function is unknown or not proven (claims.mjs).
export const DURATION = 44; // seconds

// The spoken take (narration.py 'voice'): scene k plays from at[k] to at[k+1] seconds, cut at the pauses between paragraphs.
export const VOICE = { file: 'narration-voice.m4a', at: [0, 6.8, 20.3, 34.3, 40.75, 53, 72], duration: 72 };

export const SCENES = [
  { id: 'intro', from: 0, to: 4, kicker: 'mettlegate 0.17.0', title: 'Your agent says it is done.', caption: 'mettlegate makes it show the proof first.', claims: ['build.edit'] },
  { id: 'proof', from: 4, to: 12, kicker: '1  Proof, not promises', title: 'Only real test output counts', caption: 'The prove gate stays shut until the tests run. CI runs them again and ignores committed proof.', claims: ['build.prove', 'build.junit', 'teams.ci'] },
  { id: 'around', from: 12, to: 21, kicker: '2  No way around', title: 'Every path meets the gate', caption: 'Shell writes, another repo, the gate itself, other agents: each is refused, and the rule is named.', claims: ['build.shellgate', 'build.abswrite', 'repo.one', 'gate.selfguard', 'agent.hook', 'refusal.label'],
    paths: [['shell write', 'build.shell'], ['another repo', 'one-repo'], ['edit the gate', 'gate.self'], ['other agents', 'same rules']] },
  { id: 'skip', from: 21, to: 29, kicker: '3  Only you can skip', title: 'An excuse needs proof the gate checks', caption: 'Each skip is logged and shown to you next session. Your own grant cannot be forged by an agent.', claims: ['excuse.proof', 'excuse.grant', 'excuse.notice', 'overrides.log'] },
  { id: 'tokens', from: 29, to: 37, kicker: '4  Token control', title: 'Long output shrinks. Errors stay.', caption: 'Secrets are redacted, big files get an outline, and each task, agent and model has a budget with a hard stop.', claims: ['out.squeeze', 'out.redact', 'tok.read', 'spend.gate', 'budget.agents'] },
  { id: 'ship', from: 37, to: 44, kicker: '5  Ship with receipts', title: 'Reviewed, audited, shipped', caption: 'The pushed commit has a review. Ship needs a five-check security audit and no secrets staged.', claims: ['review.push', 'ship.security', 'ship.deploy'],
    audit: ['Secrets', 'Personal data', 'Production', 'Auth and input', 'Attacker review'] },
];
