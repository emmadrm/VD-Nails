const popupSubscribers = new Set();
const pendingPopups = [];

export const subscribeToPopupMessages = (subscriber) => {
  popupSubscribers.add(subscriber);
  pendingPopups.splice(0).forEach(subscriber);
  return () => popupSubscribers.delete(subscriber);
};

const showPopupMessage = (message, variant) => {
  const popup = { message: String(message ?? ''), variant };
  if (popupSubscribers.size === 0) pendingPopups.push(popup);
  else popupSubscribers.forEach(subscriber => subscriber(popup));
};

export const toast = {
  success: message => showPopupMessage(message, 'success'),
  error: message => showPopupMessage(message, 'error'),
  info: message => showPopupMessage(message, 'info'),
  warning: message => showPopupMessage(message, 'warning')
};
