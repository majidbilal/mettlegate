// A scene may only claim what the registry proves: each named function must exist and be proven or shipped.
const OK = new Set(['proven', 'shipped']);
export function checkClaims(scenes, registry) {
  const out = [];
  for (const s of scenes) {
    if (!s.claims?.length) out.push(`${s.id}: names no function`);
    for (const id of s.claims || []) {
      const f = registry.functions?.[id];
      if (!f) out.push(`${s.id}: ${id} is not in the registry`);
      else if (!OK.has(f.status)) out.push(`${s.id}: ${id} is ${f.status}, not proven`);
    }
  }
  return out;
}
