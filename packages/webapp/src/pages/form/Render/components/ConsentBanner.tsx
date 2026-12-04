import { CSSProperties, FC } from 'react'

interface ConsentBannerProps {
  locale?: string
  onAccept: () => void
  onDecline: () => void
}

const TEXTS: Record<string, { message: string; accept: string; decline: string }> = {
  en: {
    message: 'We use cookies to measure the results of our ads. Do you accept?',
    accept: 'Accept',
    decline: 'Decline'
  },
  pt: {
    message: 'Usamos cookies para medir o resultado dos nossos anúncios. Você aceita?',
    accept: 'Aceitar',
    decline: 'Recusar'
  },
  es: {
    message: 'Usamos cookies para medir el resultado de nuestros anuncios. ¿Aceptas?',
    accept: 'Aceptar',
    decline: 'Rechazar'
  }
}

const wrapper: CSSProperties = {
  position: 'fixed',
  left: 12,
  right: 12,
  bottom: 12,
  zIndex: 2147483000,
  display: 'flex',
  justifyContent: 'center',
  pointerEvents: 'none'
}

const card: CSSProperties = {
  pointerEvents: 'auto',
  maxWidth: 560,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 12,
  padding: '12px 16px',
  borderRadius: 12,
  background: '#ffffff',
  color: '#1f2937',
  boxShadow: '0 4px 24px rgba(0, 0, 0, 0.18)',
  font: '14px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
}

// Both choices look the same: declining must be as easy as accepting
const button: CSSProperties = {
  minHeight: 40,
  padding: '8px 16px',
  borderRadius: 8,
  border: '1px solid #1f2937',
  background: '#ffffff',
  color: '#1f2937',
  font: 'inherit',
  fontWeight: 600,
  cursor: 'pointer'
}

export const ConsentBanner: FC<ConsentBannerProps> = ({ locale, onAccept, onDecline }) => {
  const text = TEXTS[(locale || '').toLowerCase().slice(0, 2)] || TEXTS.en

  return (
    <div style={wrapper}>
      <div style={card} role="dialog" aria-label={text.message} data-heyform-consent>
        <span style={{ flex: '1 1 240px' }}>{text.message}</span>
        <span style={{ display: 'flex', gap: 8 }}>
          <button type="button" style={button} onClick={onDecline}>
            {text.decline}
          </button>
          <button type="button" style={button} onClick={onAccept}>
            {text.accept}
          </button>
        </span>
      </div>
    </div>
  )
}
