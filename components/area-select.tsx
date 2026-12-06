import { AREAS } from "@/src/lib/geo";

export function AreaSelect({ name, locale, defaultValue, label }: { name: string; locale: string; defaultValue?: string | null; label: string }) {
  return (
    <label className="block">
      <span className="text-xs text-muted">{label}</span>
      <select name={name} className="input" defaultValue={defaultValue ?? ""}>
        <option value="">—</option>
        {AREAS.map((a) => (
          <option key={a.id} value={a.id}>{locale === "zh-CN" ? `${a.zh} ${a.en}` : a.en}</option>
        ))}
      </select>
    </label>
  );
}
