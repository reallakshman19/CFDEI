export type FieldValues = Record<string, string | number | undefined>;
export function number(v: FieldValues, name: string, min = -Infinity, strict = false): number {
  const raw = v[name];
  if (raw === undefined || (typeof raw === "string" && !raw.trim()) ||
      (typeof raw !== "string" && typeof raw !== "number")) throw Error(name + " is required");
  const n = Number(raw);
  if (!Number.isFinite(n) || (strict ? n <= min : n < min)) throw Error(name + " is outside its numerical domain");
  return n;
}
export function optional(v: FieldValues, name: string, min = -Infinity, strict = false): number | undefined {
  return v[name] === undefined || v[name] === "" ? undefined : number(v, name, min, strict);
}
export function integer(v: FieldValues, name: string, min: number, max: number) {
  const n = number(v, name, min);
  if (!Number.isInteger(n) || n > max) throw Error(name + " must be an integer in " + min + "–" + max);
  return n;
}
export function selection<T extends string>(v: FieldValues, name: string, allowed: readonly T[]): T {
  const value = v[name];
  if (!allowed.includes(value as T)) throw Error("Select " + name);
  return value as T;
}
export function close(a: number, b: number, tol = 1e-4) {
  return Math.abs(a-b) <= tol * Math.max(Math.abs(a), Math.abs(b), 1e-12);
}
export type EngineeringResult = {
  values: Record<string, number | string | null>;
  warnings: string[];
  series?: {label: string; x: number[]; y: number[]}[];
  mesh?: {nx: number; ny: number; lx: number; ly: number; active: number[]; field: number[]; origin_x_m?:number; origin_y_m?:number; dx_m?:number; dy_m?:number};
};
