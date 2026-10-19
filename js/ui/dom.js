import {$} from "../util.js";

export const els = {};

export function cacheEls(){
  Object.assign(els,{
    form:$("searchForm"), input:$("username"), btn:$("checkBtn"),
    recents:$("recents"),
    landing:$("landing"), workspace:$("workspace"), repoView:$("repoView"), hero:$("hero"),
    profile:$("profileCard"), stats:$("statsRow"), dialBlock:$("dialBlock"), dialFill:$("dialFill"), dialNum:$("dialNum"), readout:$("readout"), changes:$("changesReadout"),
    tabs:$("tabs"), tabInd:$("tabInd"),
    viewTitle:$("viewTitle"), viewDesc:$("viewDesc"),
    filter:$("filter"),
    status:$("status"), statusText:$("statusText"),
    wrap:$("listWrap"), canvas:$("listCanvas"),
    listWrap:$("listWrap"),
    graphWrap:$("graphWrap"), graphCanvas:$("graphCanvas"), graphTip:$("graphTip"), graphMore:$("graphMore"),
    modeList:$("modeList"), modeGraph:$("modeGraph"),
    repos:$("reposBody"), orgs:$("orgsBody"), activity:$("activityBody"), railOrgs:$("railOrgs"),
    langCard:$("langCard"), langBar:$("langBar"),
    toasts:$("toasts"), themeBtn:$("themeToggle"), metaTheme:$("metaThemeColor"),
    tokenToggle:$("tokenToggle"), tokenPanel:$("tokenPanel"), tokenInput:$("tokenInput"),
    tokenShow:$("tokenShow"), tokenSave:$("tokenSave"), tokenClear:$("tokenClear"), apiNote:$("apiNote"),
    cmpCell:$("compareCell"), cmpForm:$("compareForm"), cmpInput:$("compareInput"),
    cmpClose:$("compareClose"), cmpBody:$("compareBody"), compareOpenBtn:$("compareOpenBtn"),
    refreshBtn:$("refreshBtn"),
    planCard:$("planCard"),
    planActions:$("planActions"),
    progressStrip:$("progressStrip"), psPages:$("psPages"), psSpent:$("psSpent"), psLeft:$("psLeft"),
    psElapsed:$("psElapsed"), psEta:$("psEta"), psBar:$("psBar"), psCancel:$("psCancel"),
    resumeBanner:$("resumeBanner"), resumeText:$("resumeText"), resumeGo:$("resumeGo"), resumeDismiss:$("resumeDismiss"),
    tbMeter:$("tbMeter"), meterCore:$("meterCore"), meterSearch:$("meterSearch"),
    suggestCell:$("suggestCell"), suggestBody:$("suggestBody"), suggestLoad:$("suggestLoad"),
    sortDD:$("sortDD"),sortDDBtn:$("sortDDBtn"),sortDDMenu:$("sortDDMenu"),
    exportDD:$("exportDD"),exportDDBtn:$("exportDDBtn"),exportDDMenu:$("exportDDMenu"),
    cmdkScrim:$("cmdkScrim"),cmdkInput:$("cmdkInput"),cmdkList:$("cmdkList"),cmdkBtn:$("cmdkBtn"),
    ciScrim:$("ciScrim"),ciList:$("ciList"),ciTotal:$("ciTotal"),ciClose:$("ciClose"),ciClearAll:$("ciClearAll"),cacheBtn:$("cacheBtn"),
    brandHome:$("brandHome"),
    heroForm:$("heroForm"), heroInput:$("heroInput"), heroGo:$("heroGo")
  });
}
