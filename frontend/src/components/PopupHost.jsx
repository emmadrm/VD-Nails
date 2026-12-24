import { useEffect, useRef, useState } from 'react';
import PopupDialog from './PopupDialog';
import { subscribeToPopupMessages } from '../utils/notifications';

const titles = {
  success: 'Ολοκληρώθηκε',
  error: 'Παρουσιάστηκε πρόβλημα',
  warning: 'Προσοχή',
  info: 'Ενημέρωση'
};

export default function PopupHost() {
  const [queue, setQueue] = useState([]);
  const nextId = useRef(0);

  useEffect(() => {
    return subscribeToPopupMessages(popup => {
      setQueue(current => [
        ...current,
        { ...popup, id: nextId.current++ }
      ]);
    });
  }, []);

  const current = queue[0];
  const closeCurrent = () => setQueue(items => items.slice(1));

  if (!current) return null;
  return (
    <PopupDialog
      key={current.id}
      title={titles[current.variant] || titles.info}
      message={current.message}
      variant={current.variant}
      onClose={closeCurrent}
    />
  );
}
