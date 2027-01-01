import {basicSetup} from 'codemirror';
import {EditorState, Compartment} from '@codemirror/state';
import {EditorView, keymap} from '@codemirror/view';
import {python} from '@codemirror/lang-python';
import {tags} from '@lezer/highlight';
import {HighlightStyle, indentUnit, syntaxHighlighting} from '@codemirror/language';
import {indentWithTab} from '@codemirror/commands';
import {acceptCompletion, completeFromList} from '@codemirror/autocomplete';

const common = ['math','statistics','random','collections','heapq','bisect','itertools','functools','typing'];
const modules = {
 math:['sqrt','ceil','floor','log','exp','gcd','comb','factorial','inf','pi','isclose'],
 statistics:['mean','median','variance','stdev','pstdev'],
 random:['random','randint','choice','choices','sample','seed','shuffle'],
 collections:['Counter','defaultdict','deque'], heapq:['heappush','heappop','heapify','nlargest','nsmallest'],
 bisect:['bisect_left','bisect_right','insort'], itertools:['combinations','permutations','product','accumulate','chain'],
 functools:['cache','lru_cache','reduce'], typing:['List','Tuple','Dict','Set','Optional','Iterable']
};
// Colours come from the page's CSS variables, so the editor follows light and dark with everything else.
const highlight = HighlightStyle.define([
 {tag:[tags.keyword,tags.modifier],color:'var(--code-keyword)'},
 {tag:[tags.name,tags.propertyName],color:'var(--code-name)'},
 {tag:[tags.function(tags.variableName),tags.function(tags.propertyName)],color:'var(--code-function)'},
 {tag:[tags.function(tags.definition(tags.variableName)),tags.definition(tags.className)],color:'var(--ink)',fontWeight:'600'},
 {tag:[tags.operator,tags.operatorKeyword,tags.escape],color:'var(--code-operator)'},
 {tag:[tags.string,tags.special(tags.string)],color:'var(--code-string)'},
 {tag:[tags.number,tags.className,tags.typeName,tags.self],color:'var(--code-number)'},
 {tag:[tags.bool,tags.null],color:'var(--code-constant)'},
 {tag:[tags.comment,tags.meta],color:'var(--code-comment)',fontStyle:'italic'},
 {tag:tags.invalid,color:'var(--bad)'}
]);
const theme = EditorView.theme({
 '&':{height:'100%',width:'100%',fontSize:'14px',color:'var(--ink)',backgroundColor:'var(--paper)'},
 '&.cm-focused':{outline:'none'},
 '.cm-scroller':{overflow:'auto',fontFamily:'var(--mono)',lineHeight:'1.65'},
 '.cm-content':{padding:'14px 0',caretColor:'var(--ink)'},
 '.cm-cursor, .cm-dropCursor':{borderLeftColor:'var(--ink)',borderLeftWidth:'2px'},
 '.cm-gutters':{backgroundColor:'var(--paper)',color:'var(--soft)',border:'none',paddingLeft:'8px'},
 // See-through, because the selection is drawn underneath and a solid colour would hide it on this line.
 '.cm-activeLine, .cm-activeLineGutter':{backgroundColor:'color-mix(in srgb, var(--ink) 6%, transparent)'},
 '.cm-activeLineGutter':{color:'var(--ink)'},
 '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground':{background:'var(--select)'},
 '.cm-selectionMatch':{backgroundColor:'var(--select)'},
 '.cm-searchMatch':{backgroundColor:'var(--mark)',color:'var(--on-mark)'},
 '&.cm-focused .cm-matchingBracket, .cm-matchingBracket':{backgroundColor:'var(--select)'},
 '.cm-foldPlaceholder':{backgroundColor:'var(--wash)',border:'none',color:'var(--soft)'},
 '.cm-panels':{backgroundColor:'var(--wash)',color:'var(--ink)'},
 '.cm-panels-bottom':{borderTop:'1px solid var(--line)'},
 '.cm-textfield':{backgroundColor:'var(--paper)',borderColor:'var(--line)',color:'var(--ink)'},
 '.cm-button':{backgroundImage:'none',backgroundColor:'var(--paper)',borderColor:'var(--line)',color:'var(--ink)'},
 '.cm-tooltip':{backgroundColor:'var(--paper)',border:'1px solid var(--line)',color:'var(--ink)'},
 '.cm-tooltip-autocomplete > ul > li[aria-selected]':{backgroundColor:'var(--ink)',color:'var(--paper)'}
});
function libraryCompletion(context){
 const before=context.matchBefore(/\b\w+\.\w*/);
 if(before){const [module,prefix]=before.text.split('.');if(modules[module])return {from:before.to-prefix.length,options:modules[module].map(label=>({label,type:'function'})),validFor:/^\w*$/};}
 return completeFromList([...common.map(label=>({label,type:'namespace'})), ...Object.values(modules).flat().map(label=>({label,type:'function'}))])(context);
}
window.createCodeEditor = (parent, onChange) => {
 const readOnly = new Compartment();
 const create = (doc='') => EditorState.create({doc,extensions:[basicSetup,python(),theme,syntaxHighlighting(highlight),
  indentUnit.of('    '),keymap.of([{key:'Tab',run:acceptCompletion},indentWithTab]),EditorState.tabSize.of(4),
  python().language.data.of({autocomplete:libraryCompletion}),
  EditorView.contentAttributes.of({'aria-label':'Python solution','spellcheck':'false'}),
  readOnly.of(EditorState.readOnly.of(false)),
  EditorView.updateListener.of(update=>{if(update.docChanged)onChange();})]});
 const view = new EditorView({state:create(),parent});
 const states = new Map();
 return {
  get value(){return view.state.doc.toString();},
  save(id){states.set(id,view.state);},
  load(id,doc,start=0){ // a first visit opens at the function, not at the imports above it
   view.setState(states.get(id)||create(doc));
   if(states.has(id)||!start)return;
   view.dispatch({selection:{anchor:start}});
   // Not scrollIntoView: that scrolls the whole page too, past the question on a phone.
   view.requestMeasure({read:()=>view.lineBlockAt(start).top,write:top=>{view.scrollDOM.scrollTop=top;}});
  },
  lock(value){view.dispatch({effects:readOnly.reconfigure([EditorState.readOnly.of(value),EditorView.editable.of(!value)])});},
  prepend(text){view.dispatch({changes:{from:0,insert:text},selection:{anchor:text.length}});},
  focus(){view.focus();}
 };
};
