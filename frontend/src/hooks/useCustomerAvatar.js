import { useState } from "react";

export const customerAvatars = [
  { url: "/avatars/red-hood.jpg", vi: "Mũ đỏ", en: "Red hood" },
  { url: "/avatars/portrait.webp", vi: "Chân dung", en: "Portrait" },
];

export function useCustomerAvatar(src) {
  const [failed, setFailed] = useState(null);
  const url = src && src !== failed ? src : customerAvatars[0].url;
  return { url, onError: () => setFailed(url) };
}
