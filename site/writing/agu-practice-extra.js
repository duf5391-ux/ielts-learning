import {writingFetch,writingStorage,signedIn,hasWritingJob} from './transport.js';
'use strict';
const extraGroups={
  co2:{type:'line',lesson:'P02 · 动态图基础',short:'四国碳排放',title:'四国人均二氧化碳排放',subtitle:'1967–2007 年 · 每人每年公吨',heading:'分组、转折与大小等超',kicker:'LINE GRAPH / P02',image:'./assets/priority-review/agu-p02-carbon.jpg',crop:[70,110,590,500],note:'使用课件左侧的碳排放图。每个数值均为人均排放量，单位为公吨；数据按原图约读。',vocab:[['carbon dioxide emissions per person','人均二氧化碳排放量'],['metric tonnes','公吨'],['the United Kingdom / Sweden','英国 / 瑞典'],['Italy / Portugal','意大利 / 葡萄牙'],['level off / surpass','趋于稳定 / 超过'],['the figure for… / that for…','某项数值 / 承接前面的数值']],questions:[
    ['引言与时间跨度','该图展示了英国、瑞典、意大利和葡萄牙在 1967 至 2007 这四十年间，人均二氧化碳排放量的变化。','可尝试 over a 40-year period'],
    ['相反趋势分组','总体而言，英国和瑞典的人均排放量下降，意大利和葡萄牙的人均排放量上升。','可用 while / whereas 连接两组'],
    ['前期稳定随后下降','英国的人均排放量在最初十年保持在接近 11 吨的水平，之后下降，到 2007 年约为 9 吨。','可沿用 after which'],
    ['先升到峰值再下降','瑞典的人均排放量从 1967 年的约 8.5 吨升至 1977 年的略高于 10 吨，随后降至 2007 年的约 5.5 吨。','可选 peak at / reach a peak of'],
    ['上升后进入平台','意大利的人均排放量从 1967 年的约 4 吨上升到 1997 年的接近 8 吨，此后十年基本保持稳定。','可尝试 level off'],
    ['起点与相等的终点','葡萄牙的人均排放量从约 1 吨增至 2007 年的约 5.5 吨，最终与瑞典接近。','可选 reach a similar level to'],
    ['超过另一类别','到 1997 年，意大利的人均排放量已升至接近 8 吨，超过了瑞典。','可尝试 surpassing that for…'],
    ['最大与大部分时间最小','英国在整个时期的人均排放量最高，葡萄牙在大部分时期最低。','throughout the period / for most of the period'],
    ['比较下降幅度','1977 至 2007 年间，英国的人均排放量下降约 2 吨，瑞典下降约 5 吨；瑞典的降幅更大。','可尝试 declined more significantly'],
    ['范围与差距缩小','到 2007 年，四国的人均排放量约在 5.5 至 9 吨之间，国家间的差距比 1967 年明显缩小。','可选 range from…to… / the gap narrowed']
  ]},
  jobs:{type:'line',lesson:'P04 · 动态图进阶',short:'四行业就业',title:'美国四个行业的就业人数',subtitle:'1960–2020 年 · 每 20 年记录 · 百万人',heading:'把数据点连成完整走势',kicker:'LINE GRAPH / P04',image:'./assets/priority-review/agu-p04-jobs.jpg',crop:[45,150,490,420],note:'图中纵轴以百万人为单位。15 million 对应 1500 万人。各年份为 1960、1980、2000、2020。',vocab:[['manufacturing / retail','制造业 / 零售业'],['agriculture / healthcare','农业 / 医疗保健'],['jobs / people employed','就业岗位 / 就业人数'],['at 20-year intervals','每隔二十年'],['be overtaken by','被……超过'],['converge / growth slowed','趋于相同 / 增长放缓']],questions:[
    ['引言与采样间隔','该图比较了美国制造业、零售业、农业和医疗保健业在 1960 至 2020 年的就业人数，每隔二十年记录一次。','可使用 namely / at 20-year intervals'],
    ['概述中的领先与被超越','制造业起初拥有最多的就业人数，后来被零售业和医疗保健业超过；后两个行业均呈现明显增长。','可尝试 was overtaken by / both of which'],
    ['一个数据点接完整变化','1960 年制造业约有 1500 万人就业，1980 年达到约 2000 万人的峰值，到 2020 年降至约 1300 万人。','可尝试 a figure that peaked at…'],
    ['整体下降与中段稳定','农业就业人数从约 600 万人降至约 200 万人，其中 1980 至 2000 年间稳定在约 300 万人。','先写整体，再补充中段'],
    ['持续上升与增速放缓','零售业就业人数从 1960 年的约 600 万人升至 2020 年的约 1600 万人，最后二十年的增速有所放缓。','可用 although the growth slowed'],
    ['明显增长','医疗保健业就业人数从 1960 年的约 200 万人增加到 2020 年的约 1600 万人。','可尝试 experienced strong growth'],
    ['不同起点最终相等','零售业和医疗保健业从不同的起点增长，到 2020 年都达到约 1600 万人。','可尝试 converge / equal'],
    ['两类共同超越','到 2020 年，零售业和医疗保健业均超过制造业，分别比制造业多约 300 万个岗位。','可用 both / each'],
    ['从某年开始一直最少','从 1980 年起，农业一直是这四个行业中就业人数最少的行业。','可用 from 1980 onwards'],
    ['整合一个主体段','把零售业和医疗保健业合写为一个主体段，交代各自起点、共同上升、2020 年相等以及超过制造业。','写 2–3 句，用自己的表达组织']
  ]},
  power:{type:'bar',lesson:'P07 · 多数据柱状图',short:'十国电力',title:'十国发电量与用电量',subtitle:'2014 年 · billion kWh 即十亿千瓦时',heading:'排名、范围与代表性数据',kicker:'BAR CHART / P07',image:'./assets/priority-review/agu-p07-power.jpg',crop:[15,180,430,470],note:'黑色柱为发电量，灰色柱为用电量。图上数值的单位均为 billion kWh；差值题由原图数值计算。',vocab:[['electricity production / consumption','发电量 / 用电量'],['generate / consume','发电 / 消耗'],['billion kWh','十亿千瓦时'],['surplus / deficit','盈余 / 缺口'],['outstrip / have a commanding lead','超过 / 遥遥领先'],['domestically / the remaining countries','在国内 / 其余国家']],questions:[
    ['引言与单位','该柱状图比较了 2014 年十个主要国家的发电量和用电量，单位为十亿千瓦时。','可用 in terms of / measured in'],
    ['概述中的明显领先','中国和美国的发电量与用电量都明显高于其余八个国家。','可选 have a commanding lead'],
    ['最大值与对应的消费量','中国以 5398 十亿千瓦时的发电量位居第一，用电量为 5322 十亿千瓦时，两项数值非常接近。','可用 took the lead / nearly as high as'],
    ['两个动作与最大差值','美国发电量为 4099 十亿千瓦时，用电量为 3866 十亿千瓦时；发电量比用电量多 233 十亿千瓦时，这一差值为十国最高。','可用 producing… and consuming…'],
    ['唯一的例外','德国是唯一用电量超过发电量的国家，两项数据分别为 582.5 和 526.6 十亿千瓦时。','可用 the only country where…'],
    ['用范围概括其余国家','其余八国的发电量从韩国的 485.1 十亿千瓦时到俄罗斯的 1057 十亿千瓦时不等。','可用 ranged from…to…'],
    ['倍数比较','中国的发电量约为俄罗斯的五倍。','可用 five times as high as / five times that of'],
    ['分别对应两个数字','印度和加拿大的发电量分别为 871 和 618.9 十亿千瓦时。','可用 respectively'],
    ['同一国家内的高低比较','俄罗斯的发电量为 1057 十亿千瓦时，略高于其 1038 十亿千瓦时的用电量。','可用 slightly higher than'],
    ['把主要特征合成概述','写两句概述，覆盖中美在两项指标中领先，以及除德国外各国发电量均高于用电量。','先组织特征，再安排主语和连接']
  ]},
  visits:{type:'bar',lesson:'题库 · 动态柱状图',short:'网站访问量',title:'网站使用首年与次年访问量',subtitle:'9 月至次年 8 月 · 两个使用年度 · 访问次数',heading:'在柱状图里写趋势',kicker:'BAR CHART / QUESTION BANK',image:'./assets/jiufen-writing/ac23bca2e908dd8c5032e221.jpeg',crop:null,unit:'2084893975207542786',note:'蓝绿色为第一个使用年度，红色为第二个使用年度。指标为访问次数；原图按月份呈现，数值按图约读。',vocab:[['visits to a community website','社区网站访问次数'],['the first / second year of use','使用的第一年 / 第二年'],['monthly figures','每月的数据'],['reach a low / peak at','降至低点 / 达到峰值'],['with the exception of August','八月为例外'],['ten times as high as','为……的十倍']],questions:[
    ['双年度月度数据引言','该柱状图比较了一家社区网站在使用第一年和第二年各月份的访问次数，月份从九月到八月。','两个系列分别为首年和次年'],
    ['概述与例外','第二年的访问次数在大多数月份都高于第一年，八月呈现相反的大小关系。','可用 except in August'],
    ['上升后稳定','第一年的访问次数从九月的约 2000 次增加到十一月的约 10000 次，并在十二月维持这一水平。','可用 remained at that level'],
    ['最低点与连续两月相同','第一年二月和三月的访问次数均约为 1000 次，是这一年最低的水平。','可用 each / the lowest figure'],
    ['从低点恢复到最高值','第一年的访问次数从三月的约 1000 次持续上升，到八月达到约 14500 次的年度最高值。','可用 rose to a peak of…'],
    ['第二年的下降阶段','第二年十一月和十二月的访问次数均约为 17000 次，此后下降，到二月和三月均约为 10000 次。','完整交代稳定与下降两段'],
    ['峰值与平台','第二年的访问次数在六月达到约 22500 次的峰值，七月维持在同一水平。','可用 peaked at / remained unchanged'],
    ['同时写终点与降幅','第二年的访问次数从七月的约 22500 次下降到八月的约 12500 次，减少了约 10000 次。','区分 fell to 与 fell by'],
    ['两组的排名反转','八月第一年的访问次数约为 14500 次，高于第二年的约 12500 次。','可用 compared with / whereas'],
    ['倍数比较','二月第二年的访问次数约为 10000 次，是第一年约 1000 次的十倍。','可用 ten times as high as']
  ]}
};
const extraQuestions={
  line:[
    ['后来超过另一活动','到 2015 年，乒乓球的参与人数已升至约 35 人，超过了武术的约 34 人。','可尝试 surpassing that for…'],
    ['同一年相等','2010 年，乒乓球和业余戏剧的参与人数均约为 20 人。','可用 each / the same number'],
    ['稳定组与前者领先','电影俱乐部和武术的参与人数总体较稳定，其中前者在整个时期一直拥有最多的参与者。','可尝试 with the former…'],
    ['把同组两项合写','乒乓球和音乐表演的参与人数均上升。前者从约 15 人增至 54 人，后者从零增至约 18 人。','可尝试 the former / the latter']
  ],
  bar:[
    ['最大两地与最低两地','购买新鲜咖啡的居民比例在悉尼和墨尔本最高，分别约为 44% 和 43%；在布里斯班和阿德莱德均约为 34%。','同一图例横向比较城市'],
    ['按差距大小分组','在悉尼，购买速溶咖啡和新鲜咖啡的居民比例相近；在布里斯班和阿德莱德，两项比例的差距明显更大。','可选 a small gap / a substantial gap'],
    ['按高低排列三个类别','去咖啡馆的居民比例在墨尔本约为 64%，其次是霍巴特的约 63% 和悉尼的约 61%。','可尝试 followed by'],
    ['整合一个主体段','用 2–3 句写去咖啡馆这一图例：把悉尼、墨尔本、霍巴特的超过 60% 合写，再交代布里斯班约 55% 和阿德莱德约 49%。','按图例分段，先分组后补数字']
  ]
};
