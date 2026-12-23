/** Logo de Ordina (marca completa). Archivo: public/ordina-logo.png */
export function OrdinaLogo({ className = "h-10 w-auto" }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/ordina-logo.png" alt="Ordina" width={678} height={209} className={className} />;
}

/** Solo la "O" del logo, para espacios pequeños. Archivo: public/ordina-mark.png */
export function OrdinaMark({ className = "h-8 w-8" }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/ordina-mark.png" alt="Ordina" width={256} height={256} className={className} />;
}
