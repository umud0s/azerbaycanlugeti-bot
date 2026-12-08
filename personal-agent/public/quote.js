// Açılış ekranının gündəlik sözü: Bakı tarixinə görə hər gün fərqli, bütün cihazlarda eyni.
(function () {
  var Q = [
    'Bu gün atdığın kiçik addım, sabahkı böyük yolun başlanğıcıdır.',
    'Yıxılmaq məğlubiyyət deyil. Yerində qalmaq məğlubiyyətdir.',
    'Özünə inanan adam yolun yarısını artıq gedib.',
    'Mükəmməl vaxtı gözləmə. Başla, vaxt özü sənə qoşular.',
    'Çətinlik səni sınamır, səni hazırlayır.',
    'Hər səhər yeni səhifədir. Onu necə yazacağın sənin əlindədir.',
    'Qorxu səni dayandırmasın. Qorxa-qorxa da irəli getmək olar.',
    'Sən düşündüyündən güclüsən, güman etdiyindən bacarıqlısan.',
    'Böyük işlər sakit və davamlı əməklə görülür.',
    'Dünənin xətası bu günün dərsi, sabahın gücüdür.',
    'Özünü başqası ilə yox, dünənki özünlə müqayisə et.',
    'İstəmək kifayət deyil. İstəyəndə hərəkət də lazımdır.',
    'Əzmkar adam dağı da yerindən oynadar.',
    'Yol uzundur, amma atdığın hər addım səni yaxınlaşdırır.',
    'Bu gün özünə sahib çıx: sözünə, vədinə, işinə.',
    'Elə yaşa ki, axşam güzgüyə baxanda razılıqla gülümsəyəsən.',
    'Uğur bir gündə gəlmir, amma hər gün qazanılır.',
    'Sənin tempin sənindir. Kimsə tez gedirsə, bu səni yavaş etmir.',
    'Bacarmadığın şey yoxdur, hələ öyrənmədiyin şey var.',
    'Sakit qal, davam et. Nəticə gec-tez gələcək.',
    'Fürsət qapını döyəndə, hazır olanlar üçün açılır.',
    'Bu gün sənə lazım olan yeganə şey başlamaqdır.',
    'Səhvdən qorxma. Səhvsiz öyrənmək olmur.',
    'İnam səni hər şeyi bacaran etmir, amma cəhd etməyə cəsarət verir.',
    'Kiçik qələbələri də qeyd et. Onlar böyük qələbənin kərpicləridir.',
    'Sən artıq çox çətin günləri geridə qoymusan. Bu gün də keçəcək.',
    'Dəyərini başqalarının fikri yox, öz əməlin müəyyən edir.',
    'Nəyisə görmək istəyirsənsə, bu gün bir saatını ona ayır.',
    'Zəhmət xəyalı həqiqətə çevirən körpüdür.',
    'Bu gün sənin üçün mükəmməl olmaq lazım deyil. Dünənkindən bir az yaxşı olmaq kifayətdir.',
    'Özünə qarşı mehriban ol. Yoldaşına necə yanaşırsansa, özünə də elə yanaş.',
    'Dayanmadıqca, yavaş getsən də irəli gedirsən.',
    'Güclü adam heç vaxt yıxılmayan deyil, hər dəfə yenidən qalxandır.',
    'Sabahı gözləmə. Sabah da bu günün davamıdır.',
    'Məqsədin aydın olanda yol da qısalır.',
    'Yaxşı işlər tələskənliklə yox, səbirlə yetişir.',
    'Sənə inanan yoxdursa, bu gün ilk inanan sən ol.',
    'Hər şey rahatlıq zonasının kənarında başlayır.',
    'Bir dəfə cəhd et, sonra bir də. Üçüncüdə artıq təcrübəlisən.',
    'Bu gün də nəyisə dəyişə bilərsən, kiçik olsa belə.',
    'Nə qədər yavaş getsən də, oturub gözləyənləri geridə qoyursan.',
    'Bu gün nəyin varsa, ona şükür et. Sabah üçün isə çalış.',
    'Sənin hekayən hələ bitməyib. Ən yaxşı fəsil irəlidə ola bilər.',
    'Hər gün özünə bir söz ver, bir də onu tut.',
    'Sözünü işlə təsdiq edən adama hamı inanır.',
    'Ən çətin hissə başlamaqdır. Başlamısansa, yarısını qurtarmısan.',
    'Özünə yaraşan inamla və sakit addımlarla irəlilə.',
    'Təşvişə qapılma. Hər şeyi bir anda həll etmək lazım deyil.',
    'Gücünü başqalarını qınamağa yox, öz işinə sərf et.',
    'Bu gün səndən yalnız ən yaxşı cəhdin gözlənilir, mükəmməllik yox.'
  ];
  try {
    var day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baku' }).format(new Date());
    var n = Math.floor(Date.parse(day + 'T00:00:00Z') / 86400000);
    var el = document.getElementById('splash-quote');
    if (el) el.textContent = Q[n % Q.length];
  } catch (e) { /* söz göstərilməsə də açılış işləyir */ }
})();
