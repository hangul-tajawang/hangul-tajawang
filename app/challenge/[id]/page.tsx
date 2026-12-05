import { Metadata, ResolvingMetadata } from "next";
import { supabase } from "@/lib/supabase";
import { LongPractice } from "@/components/long-practice/LongPractice";
import { notFound } from "next/navigation";
import React, { cache } from "react";

// 캐싱으로 무분별한 SSR 트래픽 방지. 유저 창작글이라 갱신 지연은 무방.
// 60초 → 300초 → 3600초: 5분 주기가 DO 큐(NEXT_CACHE_DO_QUEUE) 무료 한도를 넘겨 2026-09-11 완화.
// 새 글 URL은 첫 요청 시 생성되므로 바로 뜨고, 수정·완주 수만 최대 1시간 늦게 반영된다.
export const revalidate = 3600;

// 동적 경로는 generateStaticParams가 있어야 revalidate(ISR)가 실제로 적용된다.
// 없으면 매 요청이 no-store SSR이 되어 Googlebot 크롤마다 Supabase를 조회한다
// (2026-11 DB 정체 때 크롤 응답이 수십 초로 늘어난 원인). 빈 배열 = 빌드 때는 만들지 않고 첫 방문 때 생성.
export function generateStaticParams() {
  return [];
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// DB가 멈춰도 페이지가 무한정 매달리지 않게 한다.
const CONTENT_FETCH_TIMEOUT_MS = 8000;

/**
 * 없는 글이면 null(→ 404). 타임아웃·DB 오류는 throw한다.
 * 오류를 404로 뭉개면 일시적 DB 장애 때 멀쩡한 글의 404가 1시간 캐시된다.
 * cache()로 generateMetadata와 페이지 본문이 조회 1번을 공유한다.
 */
const getChallengeContent = cache(async (id: string) => {
  if (!UUID_RE.test(id)) return null;
  const { data, error } = await supabase
    .from("typing_contents")
    .select("*, profiles!typing_contents_author_id_fkey(nickname, avatar_url, best_speed), typing_comments(*, profiles(nickname, avatar_url))")
    .eq("id", id)
    .abortSignal(AbortSignal.timeout(CONTENT_FETCH_TIMEOUT_MS))
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { ...data, comment_count: data.typing_comments?.length || 0 };
});

interface Props {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Props, parent: ResolvingMetadata): Promise<Metadata> {
  const { id } = await params;
  try {
    const content = await getChallengeContent(id);
    if (!content) return { title: "글을 찾을 수 없습니다." };

    return {
      title: `${content.title} 타자 필사 연습 | 한글타자왕`,
      description: `${content.profiles?.nickname || '익명'} 작가의 글 "${content.title}"을(를) 필사하며 타자 실력을 키워보세요. 현재 ${content.complete_count}명이 함께 도전 중입니다!`,
      keywords: [
        content.title,
        `${content.title} 한글타자`,
        `${content.title} 필사연습`,
        `${content.profiles?.nickname || '익명'} 작가`,
        "유저 창작글 필사",
        "타자 챌린지"
      ],
      alternates: {
        canonical: `https://www.hangul-tajawang.com/challenge/${id}`,
      },
      openGraph: {
        title: `${content.title} | 유저 창작 타자 챌린지 | 한글타자왕`,
        description: `"${content.title}" - 감성적인 문장을 원고지에 직접 써내려가 보세요. 유저들이 직접 창작하고 공유한 글입니다.`,
        url: `https://www.hangul-tajawang.com/challenge/${id}`,
        type: "article",
        images: content.profiles?.avatar_url ? [content.profiles.avatar_url] : [],
      },
    };
  } catch (e) {
    return { title: "챌린지 상세 - 한글타자왕" };
  }
}

export default async function ChallengeDetailPage({ params }: Props) {
  const { id } = await params;
  const content = await getChallengeContent(id);
  if (!content) notFound();

  // JSON-LD Schema
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CreativeWork",
    "name": `${content.title} - 한글 타자 챌린지`,
    "author": {
      "@type": "Person",
      "name": content.profiles?.nickname || "익명 사용자"
    },
    "text": content.content,
    "interactionStatistic": {
      "@type": "InteractionCounter",
      "interactionType": "https://schema.org/CompleteAction",
      "userInteractionCount": content.complete_count || 0
    }
  };

  return (
    <div className="w-full py-8 text-on-surface">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="flex flex-col items-center">
        <LongPractice externalContent={content} />

        {/* SEO HTML Content */}
        <article className="mt-20 w-full max-w-5xl px-6 lg:px-8 animate-in fade-in duration-1000">
            <h1 className="text-3xl font-bold mb-8 border-b border-surface-high pb-4 text-zinc-900">
               {content.title} - 유저 참여형 타자 필사 연습
            </h1>
            
            <div className="prose prose-lg text-zinc-700 max-w-none">
                <p className="leading-relaxed mb-8">
                    지금 보고 계신 페이지는 한글타자왕의 유저 참여형 서비스인 <strong>필사 챌린지</strong> 공간입니다. 
                    이 글은 <strong>{content.profiles?.nickname || '익명'}</strong> 님이 직접 창작하거나 공유해주신 소중한 작품 <strong>'{content.title}'</strong> 입니다. 
                    다른 유저분들이 남긴 감성적이고 깊이 있는 문장들을 직접 원고지에 타이핑(필사)해보며, 타자 속도 증진뿐만 아니라 힐링과 사색의 시간을 가져보세요.
                </p>

                <div className="bg-surface-low p-10 rounded-2xl whitespace-pre-wrap leading-loose font-medium text-lg border border-surface-high shadow-inner">
                    <h2 className="text-2xl font-bold mb-6 text-primary">{content.title} 전문</h2>
                    <div className="text-zinc-800 font-bold">
                      {content.content}
                    </div>
                </div>
            </div>
        </article>
      </div>
    </div>
  );
}
