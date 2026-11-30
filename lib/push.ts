import "server-only";

import { createHash } from "node:crypto";
import webpush from "web-push";

import { getDatabase } from "@/lib/db";
import type { UserId } from "@/lib/users";

export type PushSubscriptionInput = {
  endpoint: string;
  expirationTime?: number | null;
  keys: { p256dh: string; auth: string };
};

function vapidConfig(): { publicKey: string; privateKey: string; subject: string } | null {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim();
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

let vapidConfigured = false;

function configureWebPush(): boolean {
  if (vapidConfigured) return true;
  const config = vapidConfig();
  if (!config) return false;
  webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);
  vapidConfigured = true;
  return true;
}

function subscriptionId(endpoint: string): string {
  return createHash("sha256").update(endpoint).digest("hex");
}

type StoredPushSubscription = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

export async function savePushSubscription(
  userId: UserId,
  subscription: PushSubscriptionInput,
): Promise<void> {
  await getDatabase()`
    insert into public.push_subscriptions (id, user_id, endpoint, p256dh, auth)
    values (${subscriptionId(subscription.endpoint)}, ${userId}, ${subscription.endpoint},
      ${subscription.keys.p256dh}, ${subscription.keys.auth})
    on conflict (endpoint) do update set user_id = excluded.user_id,
      p256dh = excluded.p256dh, auth = excluded.auth, updated_at = now()
  `;
}

export async function removePushSubscription(endpoint: string): Promise<void> {
  await getDatabase()`delete from public.push_subscriptions where endpoint = ${endpoint}`;
}

export async function removeUserPushSubscription(userId: UserId, endpoint: string): Promise<void> {
  await getDatabase()`
    delete from public.push_subscriptions where user_id = ${userId} and endpoint = ${endpoint}
  `;
}

function isGone(error: unknown): boolean {
  const statusCode = (error as { statusCode?: unknown })?.statusCode;
  return statusCode === 404 || statusCode === 410;
}

type PushMessageInput = {
  targetName: string;
  reporterName: string;
};

type PushMessage = { title: string; body: string };
type PushMessageBuilder = (input: PushMessageInput) => PushMessage;

const STRIKE_MESSAGES: PushMessageBuilder[] = [
  ({ targetName, reporterName }) => ({
    title: `The swear jar heard that, ${targetName} 👀`,
    body: `${reporterName} caught the slip. The chai fund is ₹20 stronger.`,
  }),
  ({ targetName, reporterName }) => ({
    title: `${targetName} just sponsored the chai ☕`,
    body: `${reporterName} pressed the button. Your vocabulary donated ₹20.`,
  }),
  ({ targetName, reporterName }) => ({
    title: `Breaking: ${targetName} funds the snacks 🥟`,
    body: `${reporterName} filed the report. The samosa budget says thank you.`,
  }),
  ({ targetName, reporterName }) => ({
    title: `₹20 has left ${targetName}'s wallet 💸`,
    body: `Caught by ${reporterName}. The jar grows stronger with every spicy sentence.`,
  }),
  ({ targetName, reporterName }) => ({
    title: `Mouth tax collected from ${targetName} 🧾`,
    body: `${reporterName} heard it. Apparently the walls have ears—and a payment app.`,
  }),
];

const UNDO_MESSAGES: PushMessageBuilder[] = [
  ({ targetName, reporterName }) => ({
    title: `Plot twist: ₹20 escaped the jar ↩️`,
    body: `${reporterName} reversed the strike. ${targetName}'s wallet can breathe again.`,
  }),
  ({ targetName, reporterName }) => ({
    title: `${targetName}'s wallet wins this round 🥳`,
    body: `${reporterName} called it back. The samosa budget is now under review.`,
  }),
  ({ targetName, reporterName }) => ({
    title: `Fine cancelled. Memory retained. 🫢`,
    body: `${reporterName} undid the strike. The group chat may still remember, ${targetName}.`,
  }),
];

function pushMessage(action: "strike" | "undo", eventId: string, input: PushMessageInput): PushMessage {
  const messages = action === "undo" ? UNDO_MESSAGES : STRIKE_MESSAGES;
  const index = createHash("sha256").update(`${action}:${eventId}`).digest().readUInt32BE(0) % messages.length;
  return messages[index](input);
}

export async function sendTargetPush(input: {
  targetUserId: UserId;
  targetName: string;
  reporterName: string;
  action: "strike" | "undo";
  eventId: string;
}): Promise<void> {
  if (!configureWebPush()) return;

  const subscriptions = await getDatabase()<StoredPushSubscription[]>`
    select endpoint, p256dh, auth from public.push_subscriptions
    where user_id = ${input.targetUserId}
  `;

  const message = pushMessage(input.action, input.eventId, input);
  const payload = JSON.stringify({
    title: message.title,
    body: message.body,
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    tag: `zip-my-mouth-${input.eventId}`,
    url: "/?tab=audit",
  });

  await Promise.all(subscriptions.map(async (subscription) => {
    try {
      await webpush.sendNotification({
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      }, payload);
    } catch (error) {
      if (isGone(error)) {
        await removePushSubscription(subscription.endpoint);
      } else {
        console.error("Push notification failed", error);
      }
    }
  }));
}
