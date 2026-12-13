import React from 'react';

interface EaziPrintAppIconProps {
  size?: number | string;
  className?: string;
  withText?: boolean;
  withShadow?: boolean;
}

export const EaziPrintAppIcon: React.FC<EaziPrintAppIconProps> = ({
  size = 36,
  className = '',
  withShadow = true,
}) => {
  const pixelSize = typeof size === 'number' ? `${size}px` : size;

  return (
    <img
      src="/app-icon.png"
      alt="EaziPrints App Icon"
      style={{ width: pixelSize, height: pixelSize }}
      className={`select-none shrink-0 object-contain rounded-xl ${
        withShadow ? 'drop-shadow-md' : ''
      } ${className}`}
      draggable={false}
    />
  );
};
