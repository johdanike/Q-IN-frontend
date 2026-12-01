const DEVICE_ID_KEY = 'qin_device_id';

export function getOrCreateDeviceId(): string {
  let id = localStorage.getItem(DEVICE_ID_KEY);
  if (!id || id.trim().length === 0) {
    id = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
    localStorage.setItem(DEVICE_ID_KEY, id);
  }
  return id;
}

export function regenerateDeviceId(): string {
  localStorage.removeItem(DEVICE_ID_KEY);
  return getOrCreateDeviceId();
}