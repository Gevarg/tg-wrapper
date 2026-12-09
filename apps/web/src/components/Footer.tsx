import type { MouseEvent } from 'react';

export interface LegalRequisites {
  fullName: string;
  inn: string;
  ogrn: string;
  email: string;
  phone: string;
  brandDomain: string;
}

export function getLegalRequisites(): LegalRequisites {
  return {
    fullName: import.meta.env.VITE_SMZ_FULL_NAME?.trim() || 'Геворгян Артур Арамович',
    inn: import.meta.env.VITE_SMZ_INN?.trim() || '463243548883',
    ogrn: import.meta.env.VITE_SMZ_OGRN?.trim() || '',
    email: import.meta.env.VITE_SMZ_EMAIL?.trim() || 'support@tg-wrapped-2026.online',
    phone: import.meta.env.VITE_SMZ_PHONE?.trim() || '+7 999 608-95-31',
    brandDomain: import.meta.env.VITE_BRAND_DOMAIN?.trim() || 'tg-wrapped-2026.online',
  };
}

interface FooterProps {
  onNavigate: (path: string) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  const req = getLegalRequisites();

  const handleLinkClick = (path: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    onNavigate(path);
  };

  return (
    <footer className="site-footer" data-testid="site-footer">
      <div className="footer-inner">
        <div className="footer-requisites">
          <div className="footer-title">
            Самозанятый (НПД): {req.fullName} · ИНН {req.inn}
            {req.ogrn ? ` · ОГРН/ОГРНИП ${req.ogrn}` : ''}
          </div>
          <div className="footer-contacts">
            <a href={`mailto:${req.email}`}>{req.email}</a> ·{' '}
            <a href={`tel:${req.phone.replace(/[^\d+]/g, '')}`}>{req.phone}</a>
          </div>
        </div>

        <nav className="footer-links" aria-label="Правовые документы">
          <a href="/offer" onClick={handleLinkClick('/offer')}>
            Публичная оферта
          </a>
          <a href="/privacy" onClick={handleLinkClick('/privacy')}>
            Политика обработки ПДн
          </a>
        </nav>
      </div>
    </footer>
  );
}
