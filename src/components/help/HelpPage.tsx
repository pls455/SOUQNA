import React from 'react';

export type HelpTopic = 'ads' | 'points' | 'invite';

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
          'منتج مميز: يظهر منتج واحد من اختيارك في قسم المنتجات المميزة مع علامة "إعلان ممول". (10 ₪ لليوم أو 49 ₪ للأسبوع)',
          'متجر مميز: يظهر متجرك في قسم "متاجر مميزة" في الصفحة الرئيسية. (25 ₪ للأسبوع)',
          'بانر الصفحة الرئيسية: صورة كبيرة بأعلى الصفحة الرئيسية تفتح متجرك عند الضغط عليها. (79 ₪ للأسبوع)',
        ],
      },
      {
        h: 'كيف أطلب إعلان؟',
        items: [
          'اختر نوع الإعلان والمدة من صفحة "الإعلانات" واضغط "إرسال الطلب". السعر يظهر لك قبل الإرسال.',
          'بعد الإرسال اضغط "ادفع عبر واتساب" وراسل الإدارة. الدفع يتم مع الإدارة على واتساب وليس داخل التطبيق.',
          'عندما تؤكد الإدارة استلام المبلغ يبدأ إعلانك مباشرة، ويظهر لك تاريخ انتهائه.',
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
  points: {
    title: 'نقاط سوقنا',
    intro: 'كل ما تشتريه يعطيك نقاطاً، وتستخدم النقاط كخصم في طلباتك القادمة.',
    sections: [
      {
        h: 'كيف أكسب نقاط؟',
        items: [
          'كل 20 ₪ تدفعها على المنتجات = 10 نقاط (أي 1 ₪).',
          'النقاط تُضاف بعد أن يصلك الطلب ويُسجَّل "مكتمل"، وليس قبل ذلك.',
          'رسوم التوصيل لا تدخل في حساب النقاط.',
        ],
      },
      {
        h: 'كيف أستخدمها؟',
        items: [
          'كل 10 نقاط = 1 ₪ خصم على طلبك القادم. يمكنك استخدامها من صفحة إتمام الطلب.',
          'الخصم على سعر المنتجات فقط، ولا يغطي رسوم التوصيل.',
          'إذا أُلغي الطلب أو رُفض تعود نقاطك لحسابك.',
          'كوبونات الخصم الخاصة بالمتاجر تبقى كما هي وتُحسب قبل النقاط.',
        ],
      },
    ],
  },
  invite: {
    title: 'ادعُ صديقاً واكسب',
    intro: 'شارك رابطك مع أصدقائك. عندما يكمل صديقك أول طلب ويصله، تحصل على 5 ₪ على شكل 50 نقطة.',
    sections: [
      {
        h: 'الخطوات',
        items: [
          'انسخ رابط الدعوة من تبويب "نقاطي".',
          'صديقك يفتح الرابط وينشئ حساباً جديداً.',
          'عندما يصله أول طلب له تُضاف 50 نقطة لحسابك. المكافأة مرة واحدة لكل صديق.',
        ],
      },
      {
        h: 'شروط',
        items: ['لا تحسب دعوة نفسك.', 'يجب أن يكون الطلب لدى متجر ليس متجرك.'],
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
