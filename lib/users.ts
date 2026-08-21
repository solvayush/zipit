export const USERS = [
  { id: "akash", name: "Akash Yadav", color: "#FFE342", ink: "#111111" },
  { id: "ayush", name: "Ayush Yadav", color: "#FF4FA3", ink: "#111111" },
  { id: "rishabh", name: "Rishabh Hirwe", color: "#35B9FF", ink: "#111111" },
  { id: "sarvesh", name: "Sarvesh Yogi", color: "#A8F43D", ink: "#111111" },
  { id: "hari", name: "Hari Vaghela", color: "#FF7A2F", ink: "#111111" },
  { id: "kedar", name: "Kedar Khopde", color: "#A886FF", ink: "#111111" },
  { id: "rohit", name: "Rohit Gupta", color: "#FF595E", ink: "#111111" },
  { id: "aleem", name: "Aleem", color: "#00D9C0", ink: "#111111" },
] as const;

export type ChallengeUser = (typeof USERS)[number];
export type UserId = ChallengeUser["id"];

const USER_IDS = new Set<string>(USERS.map((user) => user.id));

export function isUserId(value: string): value is UserId {
  return USER_IDS.has(value);
}

export function findUser(value: string) {
  return USERS.find((user) => user.id === value);
}
