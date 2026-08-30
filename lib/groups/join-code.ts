import { randomInt } from "node:crypto";

const CHARACTERS =
  "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomPart(length: number): string {
  return Array.from(
    { length },
    () => CHARACTERS[randomInt(CHARACTERS.length)]
  ).join("");
}

export function generateJoinCode(): string {
  return `${randomPart(4)}-${randomPart(4)}`;
}
