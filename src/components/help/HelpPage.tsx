import React from 'react';

export type HelpTopic = 'ads';

export function helpPath(topic: HelpTopic) {
  return `/help/${topic}`;
}

/** Small "معرفة المزيد" link that opens the details page without leaving the SPA state. */
export function LearnMoreLink({ topic, className = '' }: { topic: HelpTopic; className?: string }) {
  return (
    <a
      href={helpPath(topic)}
      onClick={(e) => {
        e.preventDefault();
        window.history.pushState({}, '', helpPath(topic));
        window.dispatchEvent(new Event('souqna:route'));
      }}
      className={`text-[11px] font-bold text-[#153D35] underline underline-offset-2 cursor-pointer ${className}`}
    >
      معرفة المزيد
    </a>
  );
}

const PAGES: Record<HelpTopic, { title: string; intro: string; sections: Array<{ h: string; items: string[] }> }> = {
  ads: {
    title: 'الإعلانات في سوقنا',
    intro: 'الإعلان يعرض منتجك أو متجرك في أماكن بارزة في الصفحة الرئيسية، فيراه زبائن أكثر.',
    sections: [
      {
        h: 'أنواع الإعلانات',
        items: [
          'منتج مميز: يظهر منتج واحد من اختيارك في قسم المنتجات المميزة مع علامة "إعلان ممول".',
          'متجر مميز: يظهر متجرك في قسم "متاجر مميزة" في الصفحة الرئيسية.',
          'بانر الصفحة الرئيسية: صورة كبيرة بأعلى الصفحة الرئيسية تفتح متجرك عند الضغط عليها.',
        ],
      },
      {
        h: 'كيف أطلب إعلان؟',
        items: [
          'اختر نوع الإعلان والمدة من صفحة "الإعلانات". السعر يظهر لك قبل الإرسال.',
          'إذا كان رصيدك يكفي، يُخصم السعر من رصيدك ويبدأ الإعلان فوراً دون انتظار أحد.',
          'إذا كان رصيدك لا يكفي، يُرسل الطلب ثم تضغط "ادفع عبر واتساب" وتراسل الإدارة. عندما تؤكد الإدارة استلام المبلغ يبدأ إعلانك.',
        ],
      },
      {
        h: 'رصيد الإعلانات',
        items: [
          'اشحن رصيدك عبر واتساب بأي مبلغ وفي أي وقت. تضيفه الإدارة لرصيدك بعد استلام الدفع.',
          'السعر والمدة لكل نوع إعلان تحددهما الإدارة وتظهران لك قبل الإرسال.',
          'كل ₪ في الرصيد = ₪ واحد من سعر الإعلانات، ويبقى الباقي في رصيدك.',
          'ترى رصيدك وسجل الشحن والخصم في صفحة "الإعلانات".',
        ],
      },
      {
        h: 'ملاحظات',
        items: [
          'الإعلان لا يبدأ قبل تأكيد الدفع.',
          'ينتهي الإعلان تلقائياً بعد انتهاء المدة، ويمكنك طلب إعلان جديد.',
          'يمكنك إيقاف الإعلان مؤقتاً، لكن الوقت المدفوع يستمر بالعد.',
        ],
      },
    ],
  },
};

export function HelpPage({ topic, onBack }: { topic: HelpTopic; onBack: () => void }) {
  const page = PAGES[topic];
  return (
    <div className="max-w-2xl mx-auto w-full p-4 pb-24 space-y-4" dir="rtl">
      <button type="button" onClick={onBack} className="text-xs font-bold text-[#153D35] cursor-pointer">
        ← رجوع
      </button>
      <h1 className="text-lg font-extrabold text-[#252A28]">{page.title}</h1>
      <p className="text-sm text-[#252A28] leading-7">{page.intro}</p>
      {page.sections.map((sec) => (
        <section key={sec.h} className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-2">
          <h2 className="text-sm font-extrabold text-[#153D35]">{sec.h}</h2>
          <ul className="space-y-1.5 list-disc pr-5 text-[13px] text-[#252A28] leading-6">
            {sec.items.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
