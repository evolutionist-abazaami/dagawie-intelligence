import { useEffect } from 'react';

export function MalexSignature() {
  useEffect(() => {
    if (document.querySelector('script[data-project="mds_4f36c81076b147a283af117b618fd3fa"]')) return;
    const s = document.createElement('script');
    s.src = 'https://malex-digital-signature.vercel.app/signature.min.js';
    s.defer = true;
    s.dataset.project = 'mds_4f36c81076b147a283af117b618fd3fa';
    document.body.appendChild(s);
  }, []);
  return null;
}
