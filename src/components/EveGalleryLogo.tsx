import React from 'react';

interface EveGalleryLogoProps {
  className?: string;
  width?: number;
  height?: number;
}

export const EveGalleryEmblem: React.FC<EveGalleryLogoProps> = ({
  className = '',
  width = 36,
  height = 24,
}) => {
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 603 400"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M0 0H122C157.346 0 186 28.6538 186 64V108.5C186 159.034 145.034 200 94.5 200H0V0Z"
        fill="#F43F5E"
      />
      <path
        d="M1 215H319C369.258 215 410 255.742 410 306V309C410 359.258 369.258 400 319 400H92C41.7421 400 1 359.258 1 309V215Z"
        fill="#F43F5E"
      />
      <path
        d="M206 0H504C558.676 0 603 44.3238 603 99V200H305C250.324 200 206 155.676 206 101V0Z"
        fill="#F59E0B"
      />
      <path
        d="M428 301C428 253.504 466.504 215 514 215H603V400H428V301Z"
        fill="#F59E0B"
      />
      <rect x="42" y="53" width="102" height="94" rx="47" fill="#0A0A0C" />
      <rect x="465" y="261" width="102" height="94" rx="47" fill="#0A0A0C" />
    </svg>
  );
};
