"""Default structured prompt building blocks for illustration, manga, and AI comic-drama assets."""

from typing import Any


DEFAULT_MIXER_DATA: dict[str, Any] = {
    "groups": [
        {
            "key": "role",
            "title": "1. 角色人设与题材",
            "multi": False,
            "items": [
                {
                    "id": "role_xianxia_swordsman",
                    "label": "国漫仙侠剑修",
                    "text": "原创国漫仙侠题材主角角色设定，清隽挺拔的年轻剑修，身姿飒爽凌厉，兼具名门剑宗的孤傲风骨与少年游侠的意气风发，角色辨识度极高。",
                },
                {
                    "id": "role_cyber_detective",
                    "label": "赛博都市侦探",
                    "text": "原创近未来赛博朋克都市漫剧主角设定，冷静敏锐的都市义体调查员，眼神锐利克制，兼具硬核科幻感与现代潮酷动漫美学。",
                },
                {
                    "id": "role_academy_heroine",
                    "label": "日系学院主角",
                    "text": "原创日系青春校园漫画女主设定，元气明媚又带有一丝认真倔强的学生会/社团主角，五官生动鲜明，充满日常轻喜剧与少年漫生命力。",
                },
                {
                    "id": "role_astral_alchemist",
                    "label": "星界炼金术师",
                    "text": "原创西幻魔法学院漫剧角色设定，优雅聪慧的星象炼金术师，擅长操纵星辰魔导具与光阵，兼具学者气度与奇幻冒险感。",
                },
                {
                    "id": "role_steampunk_engineer",
                    "label": "蒸汽朋克机械师",
                    "text": "原创维多利亚蒸汽朋克冒险漫画角色，朝气蓬勃的天才飞行器机械师，工具挂件齐全，充满行动力与机械工坊的烟火气。",
                },
                {
                    "id": "role_shonen_fighter",
                    "label": "热血格斗少年",
                    "text": "原创少年热血王道漫画主角设定，身手矫健、斗志昂扬的武道少年，动作张力极强，适合高燃打斗与关键分镜立绘。",
                },
                {
                    "id": "role_storybook_traveler",
                    "label": "治愈绘本旅人",
                    "text": "原创童话与手绘绘本风格冒险旅人角色，温柔好奇、随身带着地图与旧日记本的森林行者，画面充满温暖诗意。",
                },
                {
                    "id": "role_wasteland_ranger",
                    "label": "废土漫游侠",
                    "text": "原创末世废土公路漫剧角色设定，经验老到却内心温柔的荒野赏金游侠，风沙洗礼下的坚毅质感与强故事感。",
                },
                {
                    "id": "role_gothic_noble",
                    "label": "暗夜蔷薇哥特贵族",
                    "text": "原创暗夜蔷薇哥特贵族女性角色设定，容貌精致优雅，具有极高个人辨识度，兼具冷艳、神秘、端庄与暗黑浪漫的独特气质。",
                },
                {
                    "id": "role_vampire_doc",
                    "label": "奇幻吸血鬼医师",
                    "text": "原创异世界奇幻吸血鬼医师角色设定，兼具古堡贵族的冷艳气度与医师的温柔、知性、严谨稳重气质，眼神平静专注而令人安心。",
                },
                {
                    "id": "role_sword_fairy",
                    "label": "古风修仙女剑仙",
                    "text": "原创中国古风修仙女剑仙角色设定，气质超凡脱俗、清冷超然，修行天地剑道，眼神清明沉静、风姿飘逸绝尘。",
                },
                {
                    "id": "role_west_bride",
                    "label": "欧式古典贵族新娘",
                    "text": "原创欧洲古典贵族新娘角色设定，拥有精致自然的面容与极高辨识度，温柔优雅、浪漫端庄，兼具高雅礼服的华美气韵。",
                },
                {
                    "id": "role_fallen_angel",
                    "label": "暗羽天使圣女",
                    "text": "原创奇幻暗羽天使圣女角色设定，兼具神秘暗系羽翼造型与圣女的神圣气质，眼神清澈坚定，带有守望众生的慈爱与威严。",
                },
                {
                    "id": "role_kidcore",
                    "label": "写实·日系复古童趣穿搭",
                    "text": "日系复古 Kidcore 休闲日常穿搭成年模特设定，五官与体态自然协调，清新活泼、俏皮自然，保持轻松干净的日常时装风格。",
                },
            ],
        },
        {
            "key": "face",
            "title": "2. 脸型与神态表情",
            "multi": False,
            "items": [
                {
                    "id": "face_bright_youth",
                    "label": "清朗少年·剑眉星目",
                    "text": "轮廓分明的动漫少年脸型，利落剑眉与清澈有神的双眸，眼神笃定明亮，嘴角微扬带着不羁少年意气。",
                },
                {
                    "id": "face_genki_bigeyes",
                    "label": "元气漫感·亮眼微甜",
                    "text": "灵动可爱的日系漫画比例五官，大而透亮的高光双眸，生动细腻的眉眼弧度，露出自然开朗的自信微笑，感染力十足。",
                },
                {
                    "id": "face_cool_strategist",
                    "label": "冷峻高智商·克制锐利",
                    "text": "线条精致流畅的瘦削下颌线，狭长深邃的凤眼，微垂眼睑流露出冷静审视与理性克制，神态从容压场。",
                },
                {
                    "id": "face_healing_smile",
                    "label": "治愈柔光·温润微笑",
                    "text": "柔和温润的鹅蛋脸轮廓，琥珀色清透瞳孔映着暖光，眉眼弯起带着安抚人心的温柔微笑，极富亲和力。",
                },
                {
                    "id": "face_battle_focus",
                    "label": "高燃战意·凝神特写",
                    "text": "极具戏剧冲突的面部表情，双眉微蹙、瞳孔锐利收缩聚焦前方，下颌紧绷，脸颊带一丝汗意与战斗专注感，适合漫剧高潮分镜。",
                },
                {
                    "id": "face_mysterious_side",
                    "label": "神秘故事感·微侧回眸",
                    "text": "半侧三分之四角度面部构图，光影在鼻梁与眼窝交错落下一层戏剧阴影，表情若有所思且极具叙事张力。",
                },
                {
                    "id": "face_doll_cold",
                    "label": "写实·清冷鹅蛋脸",
                    "text": "柔和流畅的鹅蛋脸，下颌收窄，深邃灵动的杏眼，清晰优美的眼睑线条，自然纤长的睫毛，秀气的眉形与鼻梁，眼神清澈沉静、克制端庄，拒绝模板化网红脸。",
                },
                {
                    "id": "face_danfeng",
                    "label": "写实·古典丹凤眼",
                    "text": "古典东方美人面容，柔和流畅的鹅蛋脸，精致的下颌轮廓，深邃漂亮的丹凤眼，略微上扬的眼尾，清秀远山眉与优美唇形，眼神清冷平静坚定。",
                },
                {
                    "id": "face_ruby",
                    "label": "暗红宝石瞳（神秘疏离）",
                    "text": "柔和流畅的鹅蛋脸，精致自然的下颌轮廓，深邃杏仁眼与通透的暗红宝石色瞳孔，眼神清澈沉静、神秘，带有古老贵族的矜持与疏离感。",
                },
                {
                    "id": "face_gold",
                    "label": "淡金圣瞳（庄严慈悲）",
                    "text": "自然精致的鹅蛋脸与流畅脸部轮廓，深邃杏仁眼配通透淡金色瞳孔，秀气远山眉，目光清澈、平静、坚定而慈悲，富有史诗威严。",
                },
                {
                    "id": "face_sweet",
                    "label": "写实·娇俏微甜浅笑",
                    "text": "柔和饱满的鹅蛋脸，清澈灵动的杏仁眼，秀气自然的鼻梁与柔润唇形，带着一点自然温柔的浅笑，神态俏皮灵动而真实。",
                },
            ],
        },
        {
            "key": "skin",
            "title": "3. 画风笔触与肤质",
            "multi": False,
            "items": [
                {
                    "id": "style_cel_shading",
                    "label": "日系赛璐璐平涂",
                    "text": "精致动画电影级赛璐璐上色风格，清晰利落的闭合线稿（Lineart），明暗交界干净锐利的二分阴影，高饱和度通透色彩与细腻发丝高光。",
                },
                {
                    "id": "style_impasto_cinematic",
                    "label": "厚涂半写实电影感",
                    "text": "CG概念原画级厚涂半写实画风，丰富细腻的笔触质感，真实环境光反射（Ambient Occlusion）与次表面散射肤色，电影级光影立体度。",
                },
                {
                    "id": "style_guofeng_ink",
                    "label": "国风新水墨淡彩",
                    "text": "新中式国漫美学风格，融合传统工笔重彩与现代水墨晕染笔触，飞白线条灵动飘逸，矿石青绿与朱砂雅致配色。",
                },
                {
                    "id": "style_webtoon_clear",
                    "label": "韩漫清透条漫风",
                    "text": "现代高清全彩条漫（Webtoon）画风，纤细精致的彩铅感线稿，通透柔滑的渐变上色，绚丽的氛围光晕与高颜值视觉表现。",
                },
                {
                    "id": "style_comic_ink",
                    "label": "美漫粗墨线网点",
                    "text": "强对比度硬核美漫插画风格，富有表现力的粗细钢笔墨线与大面积纯黑阴影色块，搭配复古印刷网点纸（Halftone）与高饱和撞色。",
                },
                {
                    "id": "style_watercolor_book",
                    "label": "水彩绘本手绘纸纹",
                    "text": "柔和诗意的透明水彩手绘插画风，可见冷压水彩纸纹理与自然水渍边缘，色彩温润轻盈，充满手工温度。",
                },
                {
                    "id": "skin_cold_porcelain",
                    "label": "写实·冷调森白瓷肌",
                    "text": "极冷调森白瓷肌肤色，真实自然的肌肤纹理与柔和光影过渡，不过度磨皮，呈现自然高级摄影质感。",
                },
                {
                    "id": "skin_gold_mark",
                    "label": "写实·瓷肌+淡金圣纹",
                    "text": "冷调森白瓷肌，保留真实自然肤质与光影过渡，颈侧与手腕肩部点缀纤细克制的淡金色神圣纹路，如同天然魔纹。",
                },
                {
                    "id": "skin_dark_mark",
                    "label": "写实·瓷肌+暗灰魔纹",
                    "text": "冷调森白瓷肌，保留真实自然肌肤纹理，肩臂处点缀纤细克制的暗灰色古典魔法纹章。",
                },
            ],
        },
        {
            "key": "hair",
            "title": "4. 发型与辨识度特征",
            "multi": False,
            "items": [
                {
                    "id": "hair_high_ponytail",
                    "label": "高马尾+侠客飘带",
                    "text": "凌空束起的高挑墨黑马尾，几缕桀骜碎发垂落额侧，发间系着随风猎猎作响的赤金长布飘带，动态感极佳。",
                },
                {
                    "id": "hair_silver_goggles",
                    "label": "银白短发+战术护目镜",
                    "text": "层次感蓬松的银白色短碎发，发梢微挑，额前架着一副琥珀色镜片战术防风护目镜，科技少年感鲜明。",
                },
                {
                    "id": "hair_twin_braids_beret",
                    "label": "双麻花辫+毛呢贝雷帽",
                    "text": "温婉乖巧的栗棕色低双麻花辫垂在胸前，斜戴一顶徽章装饰的复古深红毛呢贝雷帽，青春学院氛围浓厚。",
                },
                {
                    "id": "hair_wavy_star_pins",
                    "label": "微卷长发+星辰发饰",
                    "text": "及腰的深海蓝紫渐变微卷长发，发丝流光顺滑，耳侧别着精致的黄铜星盘与水晶碎发夹，梦幻且高雅。",
                },
                {
                    "id": "hair_spiky_bandaid",
                    "label": "刺猬短发+元气创可贴",
                    "text": "利落张扬的深棕热血刺猬短发，鼻梁或脸颊贴着一枚醒目的白色卡通创可贴，展现活力好动的少年感。",
                },
                {
                    "id": "hair_jade_crown",
                    "label": "古风半披散+白玉发冠",
                    "text": "如瀑墨发半束于头顶的白玉镂空发冠之中，两鬓垂落修饰脸型的龙须刘海，随气流轻舞飞扬，仙气清逸。",
                },
                {
                    "id": "hair_xiuhe_crown",
                    "label": "红金凤凰凤冠",
                    "text": "乌黑柔顺的长发，中式古典半盘发，佩戴华贵精美的红金凤冠，融合黄金凤凰、牡丹花饰、红宝石、珍珠与金色步摇流苏，额头点缀朱红花钿，不遮挡五官。",
                },
                {
                    "id": "hair_gothic_rose",
                    "label": "暗红蔷薇荆棘冠",
                    "text": "乌黑微卷长发，维多利亚式半盘发，佩戴华美的哥特蔷薇头冠，融合黑色蕾丝蝴蝶结、暗红蔷薇、古银荆棘雕花与珍珠流苏，不遮挡五官。",
                },
                {
                    "id": "hair_pope_sun",
                    "label": "银白长发·白金日轮圣冠",
                    "text": "柔顺银白色长发，古典半盘发，佩戴华美庄严的白金圣冠，融合日轮圣徽、百合花与白色宝石，脑后悬浮淡金色神圣光环，不遮挡五官。",
                },
                {
                    "id": "hair_jade_sword",
                    "label": "乌黑半扎·白玉剑簪银花冠",
                    "text": "乌黑长发古风半扎发，佩戴空灵清雅的古风修仙头饰，融合白玉剑形发簪、银色花冠、莲花纹饰、冰蓝色灵石与轻盈流苏，不遮挡五官。",
                },
                {
                    "id": "hair_silver_branch",
                    "label": "银白花枝珍珠步摇",
                    "text": "乌黑长发低发髻或半扎发，佩戴精巧华美的银白花枝发冠，融合白玉花朵、珍珠与银饰步摇，不遮挡五官。",
                },
                {
                    "id": "hair_kidcore",
                    "label": "双麻花辫·彩色发夹小圆帽",
                    "text": "乌黑长发齐刘海配双麻花辫，佩戴彩色卡通发夹与粉色蝴蝶结，搭配奶黄色小圆帽，青春元气。",
                },
            ],
        },
        {
            "key": "structure",
            "title": "5. 服装廓形与设定",
            "multi": False,
            "items": [
                {
                    "id": "cloth_xianxia_robe",
                    "label": "国风劲装披风",
                    "text": "改良式新中式武侠立领劲装，交领右衽宽腰封束腰，外罩可拆卸不对称侠客单肩披风，下摆剪裁利落以便大幅度武打动作。",
                },
                {
                    "id": "cloth_techwear",
                    "label": "机能冲锋工装",
                    "text": "多口袋立领赛博机能风冲锋夹克，肩部与肘部带有防撞模块化护片，搭配工装机能束脚裤与快拆绑带，造型干练潮流。",
                },
                {
                    "id": "cloth_academy_uniform",
                    "label": "学院西装制服",
                    "text": "剪裁考究的深藏青学院风滚边西装外套，内搭挺括白衬衫与格纹领带/蝴蝶结，搭配百褶裙或直筒西裤与牛津鞋，青春干净。",
                },
                {
                    "id": "cloth_mage_cloak",
                    "label": "奇幻多层法师斗篷",
                    "text": "哥特与巴洛克元素交融的多层星界法师斗篷，肩部镶嵌金线星纹刺绣与金属胸针，长袍下摆层次丰富，仪式感强。",
                },
                {
                    "id": "cloth_detective_coat",
                    "label": "复古侦探风衣",
                    "text": "修身长款卡其色双排扣风衣，竖起的防风翻领搭配马甲三件套与衬衫，衣摆随迈步自然摆动，英伦推理漫剧质感。",
                },
                {
                    "id": "cloth_light_armor",
                    "label": "轻甲战袍护肩",
                    "text": "兼顾灵活性与防护性的幻想骑士轻甲设定，胸甲与流线型不对称肩铠包裹于软质战袍之外，符文纹路微微发光。",
                },
                {
                    "id": "struct_kidcore",
                    "label": "日系甜美休闲日常套",
                    "text": "草莓粉棉质卡通印花背心与粉色拉链连帽外套叠穿，搭配深海军蓝高腰A字百褶裙（白色双条纹裙边及刺绣）、白色袜裤与粉白休闲鞋，完整端庄的日常甜美休闲穿搭。",
                },
            ],
        },
        {
            "key": "material",
            "title": "6. 材质与细节表现",
            "multi": False,
            "items": [
                {
                    "id": "mat_linen_cotton",
                    "label": "亚光棉麻·自然褶皱",
                    "text": "扎实耐穿的天然亚光棉麻织物，清晰描绘关节活动处的自然拉扯褶皱与包边走线，质朴而真实。",
                },
                {
                    "id": "mat_nylon_reflective",
                    "label": "机能尼龙·夜光反光条",
                    "text": "防水哑光涂层面料搭配热压拉链与荧光高反光饰条，冷光下呈现硬核科技纤维纹理与轻微高光反射。",
                },
                {
                    "id": "mat_brocade_silk",
                    "label": "暗纹织锦·丝绸垂坠",
                    "text": "流动感极佳的古风垂坠绸缎，衣袖与披帛处隐约可见云纹暗花织锦刺绣，光泽柔和不刺眼。",
                },
                {
                    "id": "mat_leather_brass",
                    "label": "做旧皮革·黄铜扣具",
                    "text": "带有细微磨损划痕的植鞣棕色皮革背带，搭配精密抛光黄铜铆钉、齿轮扣与皮质护腕，复古工匠质感。",
                },
                {
                    "id": "mat_wool_knit",
                    "label": "毛呢针织·温暖质感",
                    "text": "厚实挺括的学院羊毛呢外套与粗棒针织开衫叠加，纹理柔和蓬松，呈现日常暖色调质感。",
                },
                {
                    "id": "mat_energy_alloy",
                    "label": "轻量化合金·微光电路",
                    "text": "拉丝钛金属与哑光碳纤维复合装甲片，缝隙间嵌有细密流动的蓝色魔导/量子能量脉络，科幻感强。",
                },
                {
                    "id": "mat_red_gold",
                    "label": "大红锦缎·金线凤凰牡丹纹",
                    "text": "主色采用正大红色真丝与华贵锦缎，边缘采用精细金线包边，满绣金色凤凰纹章、牡丹花卉、祥云、并蒂莲与如意结，华贵典雅。",
                },
                {
                    "id": "mat_black_white_silver",
                    "label": "墨黑丝绒·银线蔷薇",
                    "text": "主色采用墨黑色高级真丝缎面与丝绒，搭配象牙白丝绸与精细黑白花卉蕾丝，沿衣缘排列古银色蔷薇刺绣、荆棘藤蔓与哥特几何金属纹饰。",
                },
                {
                    "id": "mat_white_gold_pope",
                    "label": "象牙白圣绸·白金日轮百合纹",
                    "text": "主色采用象牙白与纯白高级丝绸织物，精细白金金属包边，饰有日轮圣徽、神圣纹章、百合花纹与精细金色几何纹饰。",
                },
                {
                    "id": "mat_black_crimson_silver",
                    "label": "墨黑暗酒红·古银荆棘",
                    "text": "以墨黑色丝绒为主，局部拼合暗酒红色缎面与珍珠白色装饰，精细古银色包边，刺绣哥特尖拱窗纹样、暗红蔷薇与银色几何纹饰。",
                },
                {
                    "id": "mat_moon_white_cyan",
                    "label": "月白淡青灵绸·剑纹流云莲花",
                    "text": "以月白色、银白色、淡青色与浅金色轻盈丝绸为主，衣袖与披帛饰有精细银色剑纹、流云纹、莲花纹及古典金属包边。",
                },
                {
                    "id": "mat_ivory_champagne",
                    "label": "象牙香槟金·青蓝宝石异域纹",
                    "text": "以象牙白丝绸与香槟金刺绣为主，点缀青蓝色宝石与珍珠，衣摆与衣襟带有精致金线刺绣、古典几何纹样与西域花卉纹饰。",
                },
            ],
        },
        {
            "key": "coverage",
            "title": "7. 叠穿层次与剪裁",
            "multi": False,
            "items": [
                {
                    "id": "cut_layered_collar",
                    "label": "高领防风叠穿",
                    "text": "高立领与拉链内搭形成利落的三层领口叠穿结构，有效突出颈部线条与主角神秘感。",
                },
                {
                    "id": "cut_wide_sleeves",
                    "label": "宽袖飘逸动态",
                    "text": "广袖垂坠与收紧的束袖护腕形成反差剪裁，挥手与转身时能拉出极具戏剧张力的布料弧线。",
                },
                {
                    "id": "cut_action_fit",
                    "label": "修身利落战斗剪裁",
                    "text": "贴合肩背与四肢发力线的立体裁剪，腰带收束干净利索，毫无多余累赘，适合武打连招作画。",
                },
                {
                    "id": "cut_oversized_street",
                    "label": "街头宽松落肩",
                    "text": "现代潮流插画常用的宽松落肩廓形（Oversized），上宽下窄比例协调，极具都市青春松弛感。",
                },
                {
                    "id": "cut_asymmetric_cape",
                    "label": "不对称披肩围巾",
                    "text": "单侧斜搭披肩或长条格纹围巾打破左右对称平衡，让角色剪影瞬间具有强烈记忆点。",
                },
                {
                    "id": "cov_opaque",
                    "label": "完整不透明内衬·端庄典雅",
                    "text": "服装整体采用完整不透明的高级丝绸与锦缎多层内衬，遮挡可靠、层次工整端庄。",
                },
            ],
        },
        {
            "key": "accessories",
            "title": "8. 随身道具与配饰",
            "multi": True,
            "items": [
                {
                    "id": "acc_sword_jade",
                    "label": "长剑与古玉佩",
                    "text": "腰间或背后斜背古雅青钢长剑与流苏剑穗，腰带悬挂一枚透润羊脂白玉佩",
                },
                {
                    "id": "acc_pocket_watch",
                    "label": "黄铜机械怀表",
                    "text": "胸口口袋垂下精致的雕花黄铜机械怀表与链条，散发古典推理气息",
                },
                {
                    "id": "acc_grimoire",
                    "label": "星盘与魔导书",
                    "text": "手腕佩戴微型黄铜星盘罗盘，腰侧挂着带金属包角的浮空星辰魔导书",
                },
                {
                    "id": "acc_film_camera",
                    "label": "复古旁轴相机",
                    "text": "脖间斜挎一台银黑配色复古胶片旁轴相机，记录旅途与青春日常",
                },
                {
                    "id": "acc_holo_headset",
                    "label": "全息战术耳机",
                    "text": "耳侧佩戴流线型发光战术通讯耳机与微型全息单眼目镜",
                },
                {
                    "id": "acc_travel_pack",
                    "label": "帆布行囊与卷轴",
                    "text": "背着贴满旅途徽章的复古帆布双肩行囊，侧袋插着泛黄航海图卷轴",
                },
                {
                    "id": "acc_gold_jewelry",
                    "label": "红金流苏耳坠·臂环手镯",
                    "text": "搭配精致黄金红宝石流苏耳坠、双臂金色流苏臂环、精细金手镯及红宝石戒指",
                },
                {
                    "id": "acc_scepter",
                    "label": "白金日轮权杖·白玉念珠",
                    "text": "手扶精美白金权杖（顶部日轮百合宝石结构），佩戴金色指环、白玉念珠与圣纹金属护腕",
                },
                {
                    "id": "acc_sword",
                    "label": "冷银古典仙剑·白玉剑佩",
                    "text": "佩戴白玉剑佩与银色护腕，身侧佩一柄冷银金属古典仙剑（白玉剑柄配青色灵石与流云剑穗）",
                },
                {
                    "id": "acc_black_wings",
                    "label": "漆黑天使羽翼",
                    "text": "背后展开一对巨大而精美的漆黑天使羽翼，羽毛纹理真实细密，边缘泛深灰与微弱银光",
                },
                {
                    "id": "acc_vampire",
                    "label": "银边单片眼镜·古典听诊器",
                    "text": "佩戴精致银边细框单片眼镜、白色古典短披肩与金属复古听诊器",
                },
                {
                    "id": "acc_silk_gloves",
                    "label": "古典真丝过肘长手套",
                    "text": "双手佩戴贴合手腕与小臂的古典真丝过肘长手套，展现晚宴高定礼仪与纤细手臂线条",
                },
                {
                    "id": "acc_collarbone_chain",
                    "label": "细钻项链·垂坠长耳环",
                    "text": "颈间点缀纤细精致的细钻短链，搭配随肩颈弧度轻垂的长款流苏耳环",
                },
            ],
        },
        {
            "key": "body_detail",
            "title": "9. 头身比与设定规范",
            "multi": True,
            "items": [
                {
                    "id": "ratio_75_comic",
                    "label": "7.5 头身修长漫画比例",
                    "text": "标准 7.5 头身韩漫/国漫高挑比例，肩颈与四肢舒展修长，服装饰品比例准确协调",
                },
                {
                    "id": "ratio_60_shonen",
                    "label": "6 头身少年漫活力比例",
                    "text": "灵动紧凑的 6 头身日系少年漫比例，手脚关节点清晰，适合夸张透视与跳跃动作",
                },
                {
                    "id": "ratio_30_chibi",
                    "label": "Q版 3 头身萌系设定",
                    "text": "可爱的 3 头身 Q 版卡通比例，大头小身手脚圆润，表情符号丰富，适合头像与条漫过场",
                },
                {
                    "id": "sheet_turnaround",
                    "label": "正/侧/背三视图设定表",
                    "text": "专业动画角色设定三视图（Character Turnaround Sheet），同屏横向排列正面、正侧面、背面全身站姿，服装纹理与配饰位置严格一致",
                },
                {
                    "id": "sheet_expressions",
                    "label": "多表情差分设定稿",
                    "text": "附带多组角色头像表情差分（喜、怒、惊、沉思特写），保持同一角色五官发型一致性",
                },
                {
                    "id": "body_slender_limbs",
                    "label": "写实匀称体态·肩颈舒展",
                    "text": "自然协调的写实人物体态，四肢修长匀称，肩背自然舒展挺拔",
                },
            ],
        },
        {
            "key": "style_boost",
            "title": "10. 分镜张力与特效",
            "multi": True,
            "items": [
                {
                    "id": "fx_speed_lines",
                    "label": "高燃速度线与火星粒子",
                    "text": "画面四周环绕漫画速度线与飞溅的灼热流光粒子，极具动漫高潮打击感",
                },
                {
                    "id": "fx_tyndall_light",
                    "label": "电影级丁达尔体积光",
                    "text": "斜射而入的柔和丁达尔丁达尔体积光束（God Rays），空气中浮尘微粒闪耀生辉",
                },
                {
                    "id": "fx_halftone_sfx",
                    "label": "漫画网点与分镜边框",
                    "text": "保留漫画分镜质感，边缘辅以日漫网点渐变阴影与干净的留白构图边框",
                },
                {
                    "id": "fx_petals_bokeh",
                    "label": "花瓣/雨丝前景虚化",
                    "text": "前景飘落大景深虚化的樱花花瓣或斜织细雨，极大增强画面景深与唯美氛围",
                },
                {
                    "id": "fx_cyber_neon",
                    "label": "赛博霓虹雨夜反光",
                    "text": "青色与洋红色霓虹光斑在角色衣角与地面水洼产生清晰冷暖双色边缘轮廓光",
                },
                {
                    "id": "fx_warm_film",
                    "label": "暖色回忆滤镜",
                    "text": "轻微温柔的日系老电影胶片晕影与暖阳高光溢出（Bloom），情绪氛围饱满",
                },
                {
                    "id": "boost_editorial_anchor",
                    "label": "高级时装摄影语境（防误杀）",
                    "text": "整体风格锚定于高级时装秀场与独立设计师服装试装摄影语境，强调艺术美感、人物气质与精湛制衣工艺",
                },
            ],
        },
        {
            "key": "pose_action",
            "title": "11A. 动作表演与动态",
            "multi": False,
            "items": [
                {
                    "id": "pose_turn_back",
                    "label": "迎风回眸定格",
                    "text": "**动作与仪态：** 角色站立于风中微微侧身回头看向镜头，发丝与衣摆随风向同侧飘起，眼神富有剧情悬念。",
                },
                {
                    "id": "pose_draw_sword",
                    "label": "拔剑/蓄势冲锋",
                    "text": "**动作与仪态：** 低重心前倾冲锋姿态，单手握紧武器蓄力斜指地面，身姿呈流畅的 S 型力道弓线，气势如虹。",
                },
                {
                    "id": "pose_hands_pocket",
                    "label": "插兜酷拽站姿",
                    "text": "**动作与仪态：** 单手随意插进外套口袋，重心微偏单脚自然站立，头部微抬平视前方，随性而自信。",
                },
                {
                    "id": "pose_leap_run",
                    "label": "奔跑跃起动态",
                    "text": "**动作与仪态：** 向前大幅度迈步跃起在半空的瞬间定格，双臂前后摆动平衡，披风与配饰扬起，动势十足。",
                },
                {
                    "id": "pose_hold_book",
                    "label": "抱书侧身微笑",
                    "text": "**动作与仪态：** 双手或单臂怀抱厚书本/画板站在光影下，微微歪头露出友好的微笑，日常互动感强。",
                },
                {
                    "id": "pose_think_chin",
                    "label": "托腮沉思特写",
                    "text": "**动作与仪态：** 单手轻托下巴或扶着镜框微微垂眸思考，适合文戏对话与内心独白漫剧分镜。",
                },
                {
                    "id": "pose_stand_natural",
                    "label": "写实·正面端庄直立",
                    "text": "**动作与仪态：** 自然匀称的人物比例，正面端庄直立，肩部自然放松，双臂自然垂放，神情平静沉静。",
                },
                {
                    "id": "pose_stand_full",
                    "label": "写实·全身自然直立（双手空置）",
                    "text": "**动作与仪态：** 人物四肢修长匀称，正面自然直立，双脚适度自然站立，肩背挺拔，双臂自然垂放，双手空置。",
                },
                {
                    "id": "pose_portrait_calm",
                    "label": "写实·胸像舒展沉静",
                    "text": "**动作与仪态：** 自然舒展的肩颈线条，肩部放松，表情平静专注，适合半身/头像角色卡。",
                },
            ],
        },
        {
            "key": "scene_lighting",
            "title": "11B. 镜头景别与场景",
            "multi": False,
            "items": [
                {
                    "id": "scene_white_sheet",
                    "label": "纯白设定稿背景（无干扰）",
                    "text": "**镜头与背景：** 正面中全景全身立绘，纯净浅灰/纯白无干扰设定稿背景，均匀柔和无影棚灯光，边缘轮廓清晰，方便直接抠图进漫剧资产库。",
                },
                {
                    "id": "scene_rooftop_sunset",
                    "label": "夕阳天台逆光中景",
                    "text": "**镜头与背景：** 校园天台铁丝网栏杆旁，黄金时刻橘红晚霞大逆光照射，在人物轮廓勾勒出金色镶边光，广角略带仰拍视角，电影感故事构图。",
                },
                {
                    "id": "scene_cyber_street",
                    "label": "赛博霓虹雨夜街景",
                    "text": "**镜头与背景：** 35mm 电影广角镜视角，繁华赛博夜市湿滑雨夜街道背景，虚化的全息中文/日文招牌霓虹倒影，冷暖强烈对比光影。",
                },
                {
                    "id": "scene_bamboo_cloud",
                    "label": "国风竹林云海远景",
                    "text": "**镜头与背景：** 苍翠幽深的高山竹林悬崖边，远处山峦隐约没入流动的白云雾霭，柔和天光倾泻而下，留白大气。",
                },
                {
                    "id": "scene_cafe_window",
                    "label": "复古咖啡馆窗边近景",
                    "text": "**镜头与背景：** 半身近景特写，靠在温暖木质复古咖啡馆玻璃窗边，午后暖阳穿过窗格与绿植落在肩头，柔和室内景深虚化。",
                },
                {
                    "id": "scene_heroic_lowangle",
                    "label": "电影仰拍大远景",
                    "text": "**镜头与背景：** 戏剧性低机位大仰拍（Low Angle），高耸建筑或遗迹巨石拔地而起直指苍穹，人物如立于舞台中央，史诗级压迫感。",
                },
                {
                    "id": "scene_green_34",
                    "label": "写实影棚·纯深绿背景·3/4身",
                    "text": "**镜头与背景：** 真实原生相机拍摄质感，真人高级时装试装摄影，纯深绿色无缝背景，柔和自然漫射光，真实织物与金属细节，正面平视头顶至膝盖上方的 3/4 身构图，人物居中。",
                },
                {
                    "id": "scene_white_34",
                    "label": "写实影棚·纯白背景·3/4身",
                    "text": "**镜头与背景：** 真实相机拍摄质感，角色服装试装摄影，纯白色无缝背景，柔和自然漫射光，正面平视头顶至膝盖上方的 3/4 身构图，单人居中，服装轮廓清晰。",
                },
                {
                    "id": "scene_green_full",
                    "label": "写实影棚·纯深绿背景·完整全身",
                    "text": "**镜头与背景：** 真实高级时装试装摄影质感，纯深绿色无缝背景，柔和自然漫射光，正面平视完整全身构图，从头饰顶部至鞋底全部完整入画，人物居中。",
                },
                {
                    "id": "scene_green_portrait",
                    "label": "写实影棚·纯深绿背景·胸像特写",
                    "text": "**镜头与背景：** 真实角色试装摄影，纯深绿色无缝背景，柔和自然漫射光，正面平视头顶至胸部的近景胸像构图，高分辨率突出精致五官、神态与头饰细节。",
                },
                {
                    "id": "scene_studio_editorial",
                    "label": "中画幅暗调影棚·侧逆轮廓光",
                    "text": "**镜头与背景：** 中画幅时尚大片拍摄质感，深炭灰极简无缝影棚背景，柔和主光叠加细腻侧逆轮廓光勾勒织物纹理，3/4 身构图，工艺细节清晰。",
                },
            ],
        },
        {
            "key": "negatives",
            "title": "12. 负面约束与画质保护",
            "multi": True,
            "items": [
                {
                    "id": "neg_base",
                    "label": "通用畸形与水印防护",
                    "text": "肢体结构崩坏、多余手指或手臂、面部五官扭曲、低分辨率模糊、噪点锯齿、水印、乱码签名、严重透视错误",
                },
                {
                    "id": "neg_clean_sheet",
                    "label": "设定稿纯净无杂物",
                    "text": "多余路人角色、杂乱背景建筑、遮挡服设的前景物体、截断头顶或脚踝的错误裁切",
                },
                {
                    "id": "neg_clean_line",
                    "label": "线条与配色干净度",
                    "text": "脏乱草稿线、浑浊发灰阴影、色彩溢出线框、过度油腻的塑料反光",
                },
                {
                    "id": "neg_realistic_clean",
                    "label": "写实防AI脸负面词（写实风用）",
                    "text": "网红流水线五官、整容脸、夸张尖下巴、过度磨皮、过度美颜、塑料皮肤、蜡像脸、僵硬表情、眼神空洞",
                },
            ],
        },
    ],
    "saved_combos": [
        {
            "id": "combo_xianxia_hero",
            "name": "国漫仙侠 · 剑修主角立绘",
            "include_negatives": True,
            "selections": {
                "role": ["role_xianxia_swordsman"],
                "face": ["face_bright_youth"],
                "skin": ["style_guofeng_ink"],
                "hair": ["hair_high_ponytail"],
                "structure": ["cloth_xianxia_robe"],
                "material": ["mat_brocade_silk"],
                "coverage": ["cut_wide_sleeves"],
                "accessories": ["acc_sword_jade"],
                "body_detail": ["ratio_75_comic"],
                "style_boost": ["fx_tyndall_light", "fx_petals_bokeh"],
                "pose_action": ["pose_draw_sword"],
                "scene_lighting": ["scene_bamboo_cloud"],
                "negatives": ["neg_base", "neg_clean_line"],
            },
        },
        {
            "id": "combo_cyber_drama",
            "name": "赛博漫剧 · 都市侦探分镜",
            "include_negatives": True,
            "selections": {
                "role": ["role_cyber_detective"],
                "face": ["face_cool_strategist"],
                "skin": ["style_impasto_cinematic"],
                "hair": ["hair_silver_goggles"],
                "structure": ["cloth_techwear"],
                "material": ["mat_nylon_reflective"],
                "coverage": ["cut_layered_collar"],
                "accessories": ["acc_holo_headset"],
                "body_detail": ["ratio_75_comic"],
                "style_boost": ["fx_cyber_neon"],
                "pose_action": ["pose_hands_pocket"],
                "scene_lighting": ["scene_cyber_street"],
                "negatives": ["neg_base"],
            },
        },
        {
            "id": "combo_academy_daily",
            "name": "日系治愈 · 学院日常插画",
            "include_negatives": True,
            "selections": {
                "role": ["role_academy_heroine"],
                "face": ["face_genki_bigeyes"],
                "skin": ["style_cel_shading"],
                "hair": ["hair_twin_braids_beret"],
                "structure": ["cloth_academy_uniform"],
                "material": ["mat_wool_knit"],
                "coverage": ["cut_asymmetric_cape"],
                "accessories": ["acc_film_camera"],
                "body_detail": ["ratio_60_shonen"],
                "style_boost": ["fx_warm_film", "fx_petals_bokeh"],
                "pose_action": ["pose_hold_book"],
                "scene_lighting": ["scene_rooftop_sunset"],
                "negatives": ["neg_base", "neg_clean_line"],
            },
        },
        {
            "id": "combo_character_sheet",
            "name": "漫剧资产 · 角色三视图设定卡",
            "include_negatives": True,
            "selections": {
                "role": ["role_astral_alchemist"],
                "face": ["face_healing_smile"],
                "skin": ["style_webtoon_clear"],
                "hair": ["hair_wavy_star_pins"],
                "structure": ["cloth_mage_cloak"],
                "material": ["mat_leather_brass"],
                "coverage": ["cut_asymmetric_cape"],
                "accessories": ["acc_grimoire"],
                "body_detail": ["sheet_turnaround", "sheet_expressions"],
                "style_boost": [],
                "pose_action": ["pose_hands_pocket"],
                "scene_lighting": ["scene_white_sheet"],
                "negatives": ["neg_base", "neg_clean_sheet", "neg_clean_line"],
            },
        },
        {
            "id": "combo_realistic_xianxia",
            "name": "古风写实 · 剑仙月白立绘",
            "include_negatives": True,
            "selections": {
                "role": ["role_sword_fairy"],
                "face": ["face_danfeng"],
                "skin": ["skin_cold_porcelain"],
                "hair": ["hair_jade_sword"],
                "structure": ["cloth_xianxia_robe"],
                "material": ["mat_moon_white_cyan"],
                "coverage": ["cov_opaque"],
                "accessories": ["acc_sword"],
                "body_detail": ["body_slender_limbs"],
                "style_boost": ["boost_editorial_anchor"],
                "pose_action": ["pose_stand_natural"],
                "scene_lighting": ["scene_green_34"],
                "negatives": ["neg_base", "neg_realistic_clean"],
            },
        },
        {
            "id": "combo_realistic_kidcore",
            "name": "写实日常 · 日系复古童趣穿搭",
            "include_negatives": True,
            "selections": {
                "role": ["role_kidcore"],
                "face": ["face_sweet"],
                "skin": ["skin_cold_porcelain"],
                "hair": ["hair_kidcore"],
                "structure": ["struct_kidcore"],
                "material": ["mat_linen_cotton"],
                "coverage": ["cov_opaque"],
                "accessories": ["acc_film_camera"],
                "body_detail": ["body_slender_limbs"],
                "style_boost": ["boost_editorial_anchor"],
                "pose_action": ["pose_stand_full"],
                "scene_lighting": ["scene_white_34"],
                "negatives": ["neg_base", "neg_realistic_clean"],
            },
        },
    ],
}
