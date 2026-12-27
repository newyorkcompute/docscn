'use client';

import Image from 'next/image';
import Link from 'next/link';
import {
  exampleArtifactCategories,
  type ExampleArtifactDefinition,
} from '../lib/example-artifacts';
import { getGalleryArtifactHref } from '../lib/gallery-artifacts';

const ATTRIBUTION_SOURCE = {
  label: 'The unreasonable effectiveness of HTML',
  href: 'https://thariqs.github.io/html-effectiveness/',
  author: 'Thariq Shihipar',
};

export function ExampleGallery({
  examples,
  heading = 'Example artifacts',
  description = 'Preview these self-contained HTML files locally, then publish one to start the review loop.',
  showHeader = true,
}: {
  examples: ExampleArtifactDefinition[];
  heading?: string;
  description?: string;
  showHeader?: boolean;
}) {
  const groups = exampleArtifactCategories
    .map((category) => ({
      ...category,
      examples: examples.filter((example) => example.category === category.id),
    }))
    .filter((category) => category.examples.length > 0);

  const hasThirdPartyTemplates = examples.some((e) => e.source);

  return (
    <section className="space-y-6" id="example-gallery">
      {showHeader ? (
        <div>
          <h2 className="text-2xl font-bold tracking-tight md:text-3xl">
            {heading}
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            {description}
          </p>
        </div>
      ) : null}

      <div className="grid gap-14">
        {groups.map((group) => (
          <section className="space-y-4" key={group.id}>
            <div>
              <h3 className="text-2xl font-bold tracking-tight">
                {group.title}
              </h3>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
                {group.description}
              </p>
            </div>

            <div className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
              {group.examples.map((example) => (
                <Link
                  className="group"
                  href={getGalleryArtifactHref(example.id)}
                  key={example.id}
                  prefetch={false}
                >
                  <span className="block border-2 border-foreground bg-[#f1f1ef] px-6 py-10">
                    {example.thumbnail ? (
                      <Image
                        alt=""
                        className="mx-auto h-auto w-full max-w-[180px]"
                        height={80}
                        src={example.thumbnail}
                        width={120}
                      />
                    ) : null}
                  </span>
                  <h4 className="mt-3 text-lg font-bold tracking-tight underline-offset-4 group-hover:underline">
                    {example.title}
                  </h4>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">
                    {example.description}
                  </p>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>

      {hasThirdPartyTemplates ? (
        <p className="text-sm text-muted-foreground">
          Community templates from{' '}
          <a
            className="underline underline-offset-2 hover:text-foreground"
            href={ATTRIBUTION_SOURCE.href}
            rel="noopener noreferrer"
            target="_blank"
          >
            {ATTRIBUTION_SOURCE.label}
          </a>{' '}
          by {ATTRIBUTION_SOURCE.author}.
        </p>
      ) : null}
    </section>
  );
}
