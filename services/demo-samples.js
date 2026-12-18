/**
 * Optional Analyzer Test Samples (NOT user records, NOT dashboard stats!).
 * Clearly separated from persistent PostgreSQL records per Phase 7.
 */

export const MESSAGE_SAMPLES = {
  phishing: {
    msg: 'تنبيه عاجل من InstaPay: تم إيقاف محفظتك مؤقتاً. لتجنب الغلق النهائي حدث بياناتك خلال ساعة عبر الرابط: https://instapay-eg-verify.com/login',
    url: 'https://instapay-eg-verify.com/login',
  },
  prize: {
    msg: 'مبروك! كسبت 2500 جنيه كاش باك من فوري. ادخل رقم كارتك وكود OTP دلوقتي لاستلام الجائزة فوراً: http://fawry-cashback-eg.xyz/claim',
    url: 'http://fawry-cashback-eg.xyz/claim',
  },
  safe: {
    msg: 'تم تأكيد طلبك رقم 8492 بنجاح. تقدر تتابع حالة الشحنة من حسابك في التطبيق الرسمي.',
    url: 'https://myfawry.com/orders',
  },
};
