// About, Contact and Privacy, in English and Arabic (About and Contact are the website's texts).
// The privacy text is written for the app: it has no ads and no tracking. Check it before publishing to the stores.
import type { Lang } from './i18n'

export type InfoPage = 'about' | 'contact' | 'privacy'
export const EMAIL = 'wwiiiarabic@gmail.com'

interface Section {
  heading?: string
  text?: string[]
  list?: string[]
}

export const INFO: Record<Lang, Record<InfoPage, { title: string; sections: Section[]; showEmail?: boolean }>> = {
  en: {
    about: {
      title: 'About w3map',
      sections: [
        {
          text: [
            'w3map is a live map of current wars and conflicts. It brings together, in one place, what is happening on the ground: strikes and other reported events, siren alerts, areas of control and the latest news.',
          ],
        },
        {
          heading: 'What the map shows',
          list: [
            'Military sites such as bases, airports and air defence, placed from open, public sources. Locations are approximate.',
            'Strikes and other events, added by our team after checking the reports.',
            'Siren alerts, shown as they are announced on public alert channels.',
            'Fires at sea detected by satellites, from public satellite fire data.',
            'Frontlines and areas of control, drawn by our team.',
            'News headlines from Arabic and international outlets, with a link to the original article.',
          ],
        },
        {
          heading: 'How reliable it is',
          text: [
            'We review reports before publishing them, but information during a war changes fast and can be incomplete or wrong. Satellite fire detections are automatic and can include ships, gas flares or other heat sources.',
          ],
        },
        {
          heading: 'Not a safety tool',
          text: ['Do not use this map to make decisions about your safety. Always follow the instructions of your civil defence and official authorities.'],
        },
        { heading: 'Corrections', text: [`Seen a mistake or something missing? Write to us at ${EMAIL}.`] },
      ],
    },
    contact: {
      title: 'Contact us',
      showEmail: true,
      sections: [
        {
          text: ['We read every message. Write to us about:'],
          list: ['A mistake on the map, or information that is missing', 'Questions about the map or its sources', 'Press and partnership requests', 'Advertising'],
        },
        { text: ['A reply can take a few days. Please do not send us sensitive personal information.'] },
      ],
    },
    privacy: {
      title: 'Privacy policy',
      sections: [
        { heading: 'Who we are', text: [`w3map (w3map.net). You can reach us at ${EMAIL}.`] },
        {
          heading: 'What the app collects',
          text: [
            'You can use the app without an account, and we do not ask for your name, email or location. The app shows no ads and has no tracking or analytics.',
            'Our servers keep standard technical logs (such as IP address and the requests made) for security and to keep the service running. We keep these logs for a limited time and do not sell them.',
          ],
        },
        {
          heading: 'Services the app uses',
          text: ['The map is drawn with maps from MapTiler. Your phone connects to MapTiler and to our servers directly, so they receive your IP address.'],
        },
        { heading: 'Team accounts', text: ['If you log in as a member of our team, your login is kept only on your phone, in its secure storage.'] },
        { heading: 'Children', text: ['This app is not directed at children under 13.'] },
        { heading: 'Contact', text: [`For any question about your privacy: ${EMAIL}.`] },
      ],
    },
  },
  ar: {
    about: {
      title: 'من نحن',
      sections: [
        {
          text: [
            'w3map خريطة مباشرة للحروب والنزاعات الجارية. تجمع في مكان واحد ما يحدث على الأرض: الضربات والأحداث المُبلَّغ عنها، وصفارات الإنذار، ومناطق السيطرة، وآخر الأخبار.',
          ],
        },
        {
          heading: 'ماذا تعرض الخريطة',
          list: [
            'المواقع العسكرية مثل القواعد والمطارات والدفاع الجوي، استنادًا إلى مصادر علنية مفتوحة. المواقع تقريبية.',
            'الضربات والأحداث الأخرى، يضيفها فريقنا بعد التحقق من التقارير.',
            'صفارات الإنذار، تُعرض فور الإعلان عنها في قنوات الإنذار العامة.',
            'الحرائق في البحر التي ترصدها الأقمار الصناعية، من بيانات الحرائق الفضائية المتاحة للعموم.',
            'خطوط الجبهات ومناطق السيطرة، يرسمها فريقنا.',
            'عناوين الأخبار من وسائل إعلام عربية ودولية، مع رابط إلى الخبر الأصلي.',
          ],
        },
        {
          heading: 'مدى دقة المعلومات',
          text: [
            'نراجع التقارير قبل نشرها، لكن المعلومات في أوقات الحرب تتغير بسرعة وقد تكون ناقصة أو خاطئة. رصد الحرائق بالأقمار الصناعية آلي، وقد يشمل سفنًا أو شعلات غاز أو مصادر حرارة أخرى.',
          ],
        },
        { heading: 'ليست أداة للسلامة', text: ['لا تعتمد على هذه الخريطة في اتخاذ قرارات تخص سلامتك. اتبع دائمًا تعليمات الدفاع المدني والجهات الرسمية.'] },
        { heading: 'التصحيحات', text: [`لاحظت خطأً أو معلومة ناقصة؟ راسلنا على ${EMAIL}.`] },
      ],
    },
    contact: {
      title: 'تواصل معنا',
      showEmail: true,
      sections: [
        {
          text: ['نقرأ كل رسالة. راسلنا بخصوص:'],
          list: ['خطأ على الخريطة أو معلومة ناقصة', 'أسئلة عن الخريطة أو مصادرها', 'طلبات الصحافة والشراكات', 'الإعلانات'],
        },
        { text: ['قد يستغرق الرد بضعة أيام. يُرجى عدم إرسال معلومات شخصية حساسة.'] },
      ],
    },
    privacy: {
      title: 'سياسة الخصوصية',
      sections: [
        { heading: 'من نحن', text: [`w3map ‏(w3map.net). يمكنك التواصل معنا على ${EMAIL}.`] },
        {
          heading: 'ما الذي يجمعه التطبيق',
          text: [
            'يمكنك استخدام التطبيق دون حساب، ولا نطلب اسمك أو بريدك الإلكتروني أو موقعك. لا يعرض التطبيق إعلانات ولا يحتوي على أدوات تتبّع أو تحليلات.',
            'تحتفظ خوادمنا بسجلات تقنية عادية (مثل عنوان IP والطلبات المُرسلة) لأغراض الأمان ولضمان عمل الخدمة. نحتفظ بهذه السجلات لفترة محدودة ولا نبيعها.',
          ],
        },
        { heading: 'خدمات يستخدمها التطبيق', text: ['تُرسم الخريطة باستخدام خرائط MapTiler. يتصل هاتفك بـ MapTiler وبخوادمنا مباشرة، لذا يصل إليها عنوان IP الخاص بك.'] },
        { heading: 'حسابات الفريق', text: ['إذا سجّلت الدخول كعضو في فريقنا، يُحفظ تسجيل دخولك على هاتفك فقط، في مساحة التخزين الآمنة.'] },
        { heading: 'الأطفال', text: ['هذا التطبيق غير موجّه للأطفال دون 13 عامًا.'] },
        { heading: 'تواصل معنا', text: [`لأي سؤال عن خصوصيتك: ${EMAIL}.`] },
      ],
    },
  },
}
