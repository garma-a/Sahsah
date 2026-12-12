"use client";

import { ArrowRightLeft, Trophy, X } from "lucide-react";
import { useId, useRef } from "react";
import Button from "@/components/ui/button";
import { cn } from "@/lib/utils";

const chip = "rounded-pill border-2 border-navy bg-white px-2 py-0.5 text-sm font-extrabold short:py-0 short:leading-tight";

export default function RoomHelp() {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const title = useId();

  return (
    <>
      <Button variant="yellow" size="icon" className="shrink-0" aria-haspopup="dialog" aria-label="إزاي نلعب؟"
        onClick={(event) => {
          event.currentTarget.focus();
          dialog.current?.showModal();
          heading.current?.focus();
          if (dialog.current) dialog.current.scrollTop = 0;
        }}
      >؟</Button>
      <dialog ref={dialog} aria-labelledby={title}
        className="card-sa7 m-auto max-h-[90dvh] w-[min(94vw,48rem)] overflow-y-auto overscroll-contain bg-cream p-4 text-navy backdrop:bg-navy/70 sm:p-5 short:p-3">
        <div className="mb-3 flex items-center justify-between gap-2 short:mb-2">
          <h2 ref={heading} id={title} tabIndex={-1} className="font-poster text-4xl focus:outline-none short:text-3xl">إزاي نلعب؟</h2>
          <Button variant="outline" size="icon" aria-label="اقفل المساعدة" onClick={() => dialog.current?.close()}>
            <X aria-hidden className="size-5" strokeWidth={2.5} />
          </Button>
        </div>
        <div className="grid gap-4 pb-2 sm:grid-cols-2 short:gap-3">
          <HelpCard heading="كل فريق بدوره">
            <p>الفريق الأول يختار سؤال ويجاوب، وبعده الفريق التاني، وهكذا لحد ما الأسئلة تخلص.</p>
            <div aria-hidden className="mt-3 flex flex-wrap items-center gap-2 short:mt-1.5">
              <span className={cn(chip, "bg-cyan")}>الأول <span className="ms-1 rounded-pill bg-navy px-1.5 text-cream">دوركم!</span></span>
              <ArrowRightLeft className="size-5" />
              <span className={cn(chip, "bg-yellow")}>التاني</span>
            </div>
          </HelpCard>
          <HelpCard heading="٢٠٠ و٤٠٠ و٦٠٠">
            <p>في كل فئة، كل فريق بياخد سؤال ٢٠٠ وسؤال ٤٠٠ وسؤال ٦٠٠. كل ما السؤال يصعب، نقطه تزيد.</p>
            <div aria-hidden className="mt-2 grid grid-cols-[auto_repeat(3,auto)] items-center justify-start gap-1 text-center text-sm font-extrabold short:mt-1.5">
              <p className="col-span-4 text-start">فئة واحدة = ٦ أسئلة</p>
              {["الأول", "التاني"].map((team) => (
                <div key={team} className="contents">
                  <span className="me-1">{team}</span>
                  {["٢٠٠", "٤٠٠", "٦٠٠"].map((points) => <span key={points} className={chip}>{points}</span>)}
                </div>
              ))}
            </div>
          </HelpCard>
          <HelpCard heading="إنتوا الحكام">
            <p>إنتوا اللي بتقرروا مين ياخد النقط. الإجابة نص صح؟ عدّلوا السكور وادوا نص النقط.</p>
            <div aria-hidden className="mt-3 flex w-fit flex-wrap items-center gap-1.5 rounded-panel border-2 border-navy bg-cyan p-2 short:mt-1.5 short:p-1">
              <span className="font-poster text-lg">سكور الفريق</span>
              <span className={chip}>−</span>
              <span className={cn(chip, "bg-yellow")}>نص النقط</span>
              <span className={chip}>+</span>
            </div>
          </HelpCard>
          <HelpCard heading="وأهم قاعدة">
            <div className="flex items-center gap-3">
              <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-pill border-2 border-navy bg-yellow">
                <Trophy className="size-6" />
              </span>
              <div>
                <p className="font-extrabold">المهم المشاركة، مش مهم المكسب</p>
                <p>العبوا، اضحكوا، واتعلموا من بعض.</p>
              </div>
            </div>
          </HelpCard>
        </div>
      </dialog>
    </>
  );
}

function HelpCard({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <section className="rounded-panel border-[3px] border-navy bg-white p-3 font-sans text-sm leading-relaxed font-semibold shadow-chip short:p-2 short:leading-snug">
      <h3 className="mb-1 font-poster text-2xl leading-normal font-normal short:text-xl">{heading}</h3>
      {children}
    </section>
  );
}
