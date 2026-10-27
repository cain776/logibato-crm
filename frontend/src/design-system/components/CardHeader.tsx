import type { ReactNode } from 'react';
import { InfoTip, type InfoTipContent } from './InfoTip';

export function CardHeader({
  title,
  titleHelp,
  children,
  className = '',
  headingLevel = 2,
  headingId,
  headingTabIndex,
  density = 'default',
}: {
  title: string;
  /** 제목 바로 오른쪽에 표시할 인포 아이콘의 안내임. */
  titleHelp?: InfoTipContent;
  children?: ReactNode;
  className?: string;
  headingLevel?: 1 | 2 | 3;
  headingId?: string;
  /** 목차에서 제목으로 포커스를 이동할 때 -1을 전달함. */
  headingTabIndex?: -1;
  density?: 'default' | 'compact';
}) {
  const Heading = `h${headingLevel}` as 'h1' | 'h2' | 'h3';
  return (
    <div
      className={`lb-card-heading ${density === 'compact' ? 'lb-card-heading--compact' : ''} ${className}`}
    >
      {titleHelp ? (
        <div className="lb-card-heading-title">
          <Heading id={headingId} tabIndex={headingTabIndex}>
            {title}
          </Heading>
          <InfoTip label={title} content={titleHelp} />
        </div>
      ) : (
        <Heading id={headingId} tabIndex={headingTabIndex}>
          {title}
        </Heading>
      )}
      {children}
    </div>
  );
}
