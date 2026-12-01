import type { SVGProps } from 'react';

export function BatchCollectionIcon({ size = 24, ...props }: SVGProps<SVGSVGElement> & { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M21 6v10a2 2 0 0 1-2 2h-5m2-2-2 2 2 2M3 18V8a2 2 0 0 1 2-2h5M8 4l2 2-2 2M7 16h4M8 12h9M13 8h4" />
  </svg>;
}

export function BatchIcon({ size = 16, ...props }: SVGProps<SVGSVGElement> & { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M4 10V6a2 2 0 0 1 2-2h4" />
    <path d="M8 14v-4a2 2 0 0 1 2-2h4" />
    <rect x="12" y="12" width="8" height="8" rx="2" />
  </svg>;
}
