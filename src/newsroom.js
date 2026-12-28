import copy from "./newsroom.json" with { type: "json" };
export const editorial = (r) =>
  copy[r.id] && (!copy[r.id].original || copy[r.id].original === r.title)
    ? copy[r.id]
    : {};
export const headline = (r) => editorial(r).headline || r.title;
