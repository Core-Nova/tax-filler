/**
 * Text of "Phone number" and the text settings (AF21): the number and its code, the Viber opt-in and "Stop texts". Merged into
 * `messages` in messages.ts. `{name}` marks a value the screen puts in. Tone: "ти", plain and calm; no exclamation
 * marks. The texts that are sent say only that there is a new message and carry a link; the screen says so.
 */
export const phoneMessages = {
  bg: {
    'phone.title': 'Телефонен номер',
    'phone.entry.title': 'Телефон и СМС',
    'phone.entry.intro':
      'Добави и потвърди телефонен номер, ако искаш известия по СМС или във Вайбър.',
    'phone.entry.open': 'Телефон и СМС',
    'phone.back': 'Назад към профила',
    'phone.unavailable': 'Тази страница още не е достъпна.',
    'phone.intro':
      'С потвърден номер можем да ти пишем, когато има ново съобщение. Съобщението казва само това и носи връзка. В него няма лични данни.',
    'phone.loadFailed': 'Не успяхме да заредим телефонния номер.',
    'phone.numberLabel': 'Телефонен номер',
    'phone.numberHint': 'В международен вид, например +359 88 000 0000.',
    'phone.send': 'Изпрати код',
    'phone.cancel': 'Откажи',
    'phone.codeSent': 'Изпратихме код с 6 цифри по СМС.',
    'phone.pending':
      'Чакаме да потвърдиш номера, който свършва на {last}. Въведи кода с 6 цифри от СМС-а.',
    'phone.codeLabel': 'Код с 6 цифри',
    'phone.codeHint': 'Кодът важи 10 минути.',
    'phone.confirm': 'Потвърди номера',
    'phone.resend': 'Изпрати нов код',
    'phone.resendIn': 'Нов код можеш да поискаш след {seconds} сек.',
    'phone.change': 'Смени номера',
    'phone.other': 'Друг номер',
    'phone.remove': 'Премахни номера',
    'phone.removeConfirm': 'Премахни',
    'phone.removeMessage':
      'Ще спрем да ти пишем на този номер. Можеш да добавиш номер отново по всяко време.',
    'phone.verified': 'Потвърден',
    'phone.verifiedLine': 'Потвърден номер: {masked}',
    'phone.verifiedLabel': 'Потвърден номер, който свършва на {last}',
    'phone.verifiedNow': 'Номерът е потвърден.',
    'phone.removed': 'Номерът е премахнат.',
    'phone.on': 'Включено',
    'phone.off': 'Изключено',
    'phone.viber.title': 'Вайбър',
    'phone.viber.intro':
      'Ако включиш Вайбър, известията идват там, а ако не стигнат, по СМС. Съобщението казва само, че има ново съобщение, и носи връзка. По подразбиране Вайбър е изключен.',
    'phone.viber.label': 'Известия във Вайбър',
    'phone.viber.needsPhone': 'За да включиш Вайбър, първо потвърди телефонен номер.',
    'phone.viber.nowOn': 'Вайбър е включен.',
    'phone.viber.nowOff': 'Вайбър е изключен.',
    'phone.stop.title': 'Спри СМС-ите',
    'phone.stop.intro':
      'Можеш да спреш СМС-ите и съобщенията във Вайбър до този номер. Известията в приложението и по имейл остават. Спират се и ако отговориш STOP на съобщение.',
    'phone.stop.stop': 'Спри СМС-ите',
    'phone.stop.allow': 'Разреши СМС-ите отново',
    'phone.stop.stoppedNote':
      'СМС-ите са спрени. Няма да ти пишем на телефона, докато не ги разрешиш отново.',
    'phone.stop.needsPhone': 'За това е нужен потвърден номер.',
    'phone.stop.nowStopped': 'СМС-ите са спрени.',
    'phone.stop.nowAllowed': 'СМС-ите са разрешени отново.',
    'phone.texts.loadFailed': 'Не успяхме да заредим настройките за СМС.',
    'phone.error.invalid_phone':
      'Номерът не изглежда правилен. Напиши го в международен вид, например +359 88 000 0000.',
    'phone.error.same_phone': 'Този номер вече е потвърден в профила ти.',
    'phone.error.too_many_requests':
      'Поискани са твърде много кодове. Опитай след минута, а след пет за един ден – утре.',
    'phone.error.invalid_code': 'Кодът не е верен или е изтекъл. Провери го или поискай нов.',
    'phone.error.too_many_attempts': 'Твърде много грешни опити. Кодът вече не важи: поискай нов.',
    'phone.error.no_pending_phone': 'Няма номер, който чака код. Добави номер.',
    'phone.error.owner_in_person_required': 'Номерът се сменя само от самия титуляр на профила.',
    'phone.error.no_phone': 'Първо потвърди телефонен номер.',
    'phone.error.address_unavailable': 'Сега не можем да проверим номера ти. Опитай след малко.',
  },
  en: {
    'phone.title': 'Phone number',
    'phone.entry.title': 'Phone and texts',
    'phone.entry.intro': 'Add and confirm a phone number if you want notices by text or on Viber.',
    'phone.entry.open': 'Phone and texts',
    'phone.back': 'Back to account',
    'phone.unavailable': 'This page is not available yet.',
    'phone.intro':
      'With a confirmed number we can text you when there is a new message. The text says only that and carries a link. It holds no personal data.',
    'phone.loadFailed': 'We could not load your phone number.',
    'phone.numberLabel': 'Phone number',
    'phone.numberHint': 'In international format, for example +359 88 000 0000.',
    'phone.send': 'Send code',
    'phone.cancel': 'Cancel',
    'phone.codeSent': 'We sent a 6-digit code by text.',
    'phone.pending':
      'We are waiting for you to confirm the number ending in {last}. Enter the 6-digit code from the text.',
    'phone.codeLabel': '6-digit code',
    'phone.codeHint': 'The code works for 10 minutes.',
    'phone.confirm': 'Confirm number',
    'phone.resend': 'Send a new code',
    'phone.resendIn': 'You can ask for a new code in {seconds} s.',
    'phone.change': 'Change number',
    'phone.other': 'Use another number',
    'phone.remove': 'Remove number',
    'phone.removeConfirm': 'Remove',
    'phone.removeMessage':
      'We will stop texting this number. You can add a number again at any time.',
    'phone.verified': 'Confirmed',
    'phone.verifiedLine': 'Confirmed number: {masked}',
    'phone.verifiedLabel': 'Confirmed number ending in {last}',
    'phone.verifiedNow': 'The number is confirmed.',
    'phone.removed': 'The number was removed.',
    'phone.on': 'On',
    'phone.off': 'Off',
    'phone.viber.title': 'Viber',
    'phone.viber.intro':
      'If you turn Viber on, notices arrive there, and by text when Viber cannot deliver. The message says only that there is a new message and carries a link. Viber is off unless you turn it on.',
    'phone.viber.label': 'Notices on Viber',
    'phone.viber.needsPhone': 'To turn Viber on, confirm a phone number first.',
    'phone.viber.nowOn': 'Viber is on.',
    'phone.viber.nowOff': 'Viber is off.',
    'phone.stop.title': 'Stop texts',
    'phone.stop.intro':
      'You can stop texts and Viber messages to this number. Notices in the app and by email stay. They also stop if you reply STOP to a message.',
    'phone.stop.stop': 'Stop texts',
    'phone.stop.allow': 'Allow texts again',
    'phone.stop.stoppedNote':
      'Texts are stopped. We will not message your phone until you allow them again.',
    'phone.stop.needsPhone': 'This needs a confirmed number.',
    'phone.stop.nowStopped': 'Texts are stopped.',
    'phone.stop.nowAllowed': 'Texts are allowed again.',
    'phone.texts.loadFailed': 'We could not load your text settings.',
    'phone.error.invalid_phone':
      'The number does not look right. Write it in international format, for example +359 88 000 0000.',
    'phone.error.same_phone': 'This number is already confirmed on your account.',
    'phone.error.too_many_requests':
      'Too many codes were asked for. Try again in a minute, or tomorrow after five in one day.',
    'phone.error.invalid_code': 'The code is wrong or has expired. Check it or ask for a new one.',
    'phone.error.too_many_attempts':
      'Too many wrong tries. The code no longer works: ask for a new one.',
    'phone.error.no_pending_phone': 'No number is waiting for a code. Add a number.',
    'phone.error.owner_in_person_required':
      'Only the account holder in person can change the number.',
    'phone.error.no_phone': 'Confirm a phone number first.',
    'phone.error.address_unavailable': 'We cannot check your number right now. Try again shortly.',
  },
} as const;
