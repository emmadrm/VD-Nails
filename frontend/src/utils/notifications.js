const showPopupMessage = (message) => window.alert(String(message ?? ''));

export const toast = {
  success: showPopupMessage,
  error: showPopupMessage,
  info: showPopupMessage,
  warning: showPopupMessage
};
