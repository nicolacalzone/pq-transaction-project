import { useEffect, useState } from 'react';
import './storefront/storefront.css';
import { App } from './app';
import { BankConsole } from './storefront/bank-console';
import { MerchantPage } from './storefront/merchant-page';
import { ShopPage } from './storefront/shop-page';
import { ScreenNav } from './storefront/shared';

const useHash = () => {
  const [hash, setHash] = useState(() => window.location.hash || '#/');
  useEffect(() => {
    const onChange = () => setHash(window.location.hash || '#/');
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return hash;
};

function Landing() {
  return (
    <div className="sf-landing">
      <h1>Quantum-safe payment receipts</h1>
      <p>One payment, three points of view. Open each screen in its own window, side by side.</p>
      <ScreenNav current="" />
      <a className="sf-link" href="#/banking">Legacy banking UI</a>
    </div>
  );
}

export function Root() {
  const hash = useHash();
  if (hash.startsWith('#/store') || hash.startsWith('#/shop')) return <ShopPage />;
  if (hash.startsWith('#/merchant')) return <MerchantPage />;
  if (hash.startsWith('#/bank') && !hash.startsWith('#/banking')) return <BankConsole />;
  if (hash.startsWith('#/banking')) return <App />;
  return <Landing />;
}
