'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { TypingUtils, type TypingReport } from '@/lib/typing-speed';
import { SHORT_TEXT_DB } from '@/lib/short-text-data';
import { track } from '@/lib/analytics';

// 홈 첫 화면에서 클릭 없이 바로 치는 한 줄 연습.
// 첫 문장은 고정 순서라 서버 렌더 HTML에도 그대로 담긴다(랜덤이면 하이드레이션이 어긋난다).
const SENTENCES =
  SHORT_TEXT_DB.find((item) => item.category === '속담/격언')?.sentences ?? SHORT_TEXT_DB[0].sentences;

// 이 문장 수만큼 치면 본격 연습을 권한다.
const SUGGEST_AFTER = 3;

const STEPS = [
  { href: '/practice/position', label: '자리 연습', hint: '자판 위치부터' },
  { href: '/practice/word', label: '낱말 연습', hint: '단계별 낱말' },
  { href: '/practice/short', label: '짧은 글 연습', hint: '문장으로 속도 올리기' },
];

export function HomeQuickPractice() {
  const [index, setIndex] = useState(0);
  const [input, setInput] = useState('');
  const [live, setLive] = useState<TypingReport | null>(null);
  const [last, setLast] = useState<TypingReport | null>(null);
  const [switching, setSwitching] = useState(false);
  const startRef = useRef<number | null>(null);
  // 몇 문장 치고 나면 본격 연습을 한 번 권한다. 닫으면 홈에서 계속 칠 수 있고 다시 묻지 않는다.
  const [records, setRecords] = useState<number[]>([]);
  const [suggestDismissed, setSuggestDismissed] = useState(false);

  const target = SENTENCES[index % SENTENCES.length];
  const targetNorm = useMemo(() => TypingUtils.normalize(target), [target]);
  const typedNorm = TypingUtils.normalize(input);

  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (switching) return;
    const value = e.target.value;
    if (startRef.current === null && value.length > 0) {
      startRef.current = Date.now();
      track('practice_start', { mode: 'home_quick' });
    }
    setInput(value);
    const elapsed = startRef.current ? Math.max(0.1, (Date.now() - startRef.current) / 1000) : 0.1;
    const report = TypingUtils.generateReport(target, value, 0, elapsed);
    // 첫 1초는 경과 시간이 너무 짧아 타수가 수천 타로 튄다 — 그동안은 표시하지 않는다.
    setLive(elapsed >= 1 ? report : null);

    const norm = TypingUtils.normalize(value);
    if (norm.length >= targetNorm.length && norm.charAt(norm.length - 1) === targetNorm.charAt(targetNorm.length - 1)) {
      setLast(report);
      setRecords((prev) => [...prev, report.kpm]);
      setSwitching(true);
      track('practice_complete', { mode: 'home_quick', kpm: report.kpm, accuracy: report.accuracy });
      setTimeout(() => {
        setIndex((prev) => prev + 1);
        setInput('');
        setLive(null);
        startRef.current = null;
        setSwitching(false);
      }, 700);
    }
  };

  const shown = live ?? last;
  const showSuggest = !suggestDismissed && !switching && records.length >= SUGGEST_AFTER && input.length === 0;
  const averageKpm = records.length ? Math.round(records.reduce((a, b) => a + b, 0) / records.length) : 0;

  return (
    <section aria-label="바로 타자 연습" className="w-full max-w-3xl mb-6 md:mb-8 text-left">
      <div className="rounded-2xl border border-outline-variant bg-surface-lowest p-5 md:p-7">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 className="text-sm font-bold text-primary">바로 타자 연습</h2>
          <p className="text-xs text-secondary tabular-nums" aria-live="polite">
            {shown ? `${shown.kpm}타 · 정확도 ${shown.accuracy}%` : '아래 문장을 그대로 따라 쳐 보세요'}
          </p>
        </div>

        {showSuggest ? (
          <div className="rounded-xl bg-primary/5 border border-primary/20 p-5 text-center">
            <p className="text-lg font-bold break-keep">
              {records.length}문장 완료 · 평균 {averageKpm}타
            </p>
            <p className="mt-1 text-sm text-secondary break-keep">
              손이 풀렸다면, 이제 제대로 연습해 볼까요?
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link
                href="/practice/short"
                prefetch={false}
                className="rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700"
              >
                짧은 글 연습 이어서 하기
              </Link>
              <Link
                href="/test"
                prefetch={false}
                className="rounded-full border border-outline-variant bg-surface-lowest px-5 py-2.5 text-sm font-bold hover:border-primary hover:text-primary"
              >
                1분 테스트로 실력 재기
              </Link>
            </div>
            <button
              type="button"
              onClick={() => setSuggestDismissed(true)}
              className="mt-4 text-xs font-semibold text-secondary underline underline-offset-2 hover:text-primary"
            >
              여기서 계속 칠게요
            </button>
          </div>
        ) : (
          <>
          <p className="text-xl md:text-2xl font-bold leading-relaxed break-keep select-none mb-4" aria-hidden>
            {target.split('').map((char, i) => {
              let cls = 'text-zinc-400';
              if (i < input.length) {
                cls = typedNorm.charAt(i) === TypingUtils.normalize(char) ? 'text-on-surface' : 'text-red-500 underline';
              } else if (i === input.length) {
                cls = 'text-primary bg-primary/10 rounded-sm';
              }
              return <span key={i} className={cls}>{char}</span>;
            })}
          </p>

          <input
            key={index}
            type="text"
            lang="ko"
            data-typing-input
            aria-label={`따라 칠 문장: ${target}`}
            value={input}
            onChange={onChange}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="여기를 누르고 입력하세요"
            className="w-full h-14 px-4 text-lg md:text-xl font-bold rounded-xl border border-outline-variant bg-surface-low outline-hidden focus:border-primary focus:bg-surface-lowest"
          />
          </>
        )}

        <nav aria-label="타자 연습 단계" className="mt-4 grid grid-cols-3 gap-2">
          {STEPS.map((step) => (
            <Link
              key={step.href}
              href={step.href}
              prefetch={false}
              className="group rounded-xl border border-outline-variant px-3 py-3 text-center hover:border-primary"
            >
              <span className="block text-sm font-bold group-hover:text-primary">{step.label}</span>
              <span className="mt-0.5 hidden sm:block text-xs text-secondary">{step.hint}</span>
            </Link>
          ))}
        </nav>
      </div>
    </section>
  );
}
