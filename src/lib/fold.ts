/** Lower case, without accents or surrounding spaces, so that "Selángor " finds Selangor. */
export function fold(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}
