
// import { renderTemplate } from '/lib/bobber/utils/template.js;


"use strict";

let partCache = new Map();

async function renderTemplate( html, data = {}, options = {} ){

	let depth = options._depth || 0;
	let result = await processParts( html, data, depth );

	result = processLoops( result, data );
	result = processConditions( result, data );
	result = processVariables( result, data );

	if( options.minify ){
		result = minifyHtml( result );
	}

	return result;

}

async function processParts( html, data, depth = 0 ){

	if( depth > 10 || !html.includes( '<!--part:' ) ){
		return html;
	}

	let regex = /<!--part:([^{}]+|\{\{[\w.]+\}\}|[\w.\/-]*\{\{[\w.]+\}\}[\w.\/-]*)-->/g;
	let matches = [ ...html.matchAll( regex ) ];

	if( matches.length === 0 ){
		return html;
	}

	let out = '';
	let lastIdx = 0;

	for( let m of matches ){

		out += html.slice( lastIdx, m.index );
		lastIdx = m.index + m[ 0 ].length;

		let rawTarget = m[ 1 ].trim();
		let relPath = rawTarget.replace( /\{\{([\w.]+)\}\}/g, ( _, path ) => {
			let val = resolvePath( data, path );
			return ( val === null || val === undefined || typeof val === 'object' ) ? '' : String( val );
		} ).trim();

		if( !relPath || !relPath.startsWith( '/' ) || relPath.includes( '..' ) ){
			continue;
		}

		let partHtml = await fetchPartHtml( relPath );
		if( partHtml ){
			out += await processParts( partHtml, data, depth + 1 );
		}

	}

	out += html.slice( lastIdx );

	return out;

}

async function fetchPartHtml( url ){

	if( partCache.has( url ) ){
		return partCache.get( url );
	}

	try {

		let res = await fetch( url );
		if( !res.ok ){
			return '';
		}

		let text = await res.text();
		partCache.set( url, text );

		return text;

	} catch {

		return '';

	}

}

function resolvePartPath( target ){

	let clean = String( target || '' ).trim();
	if( !clean || clean.includes( '..' ) ){
		return '';
	}

	if( !clean.startsWith( '/' ) ){
		clean = `/stc/layout/${clean}`;
	}

	if( !clean.endsWith( '.html' ) ){
		clean += '.html';
	}

	return clean;

}

function processLoops( html, data ){

	let out = '';
	let pos = 0;
	const len = html.length;
	const openRegex = /<!--loop:([\w.]+)-->/g;

	while( pos < len ){

		openRegex.lastIndex = pos;
		const openMatch = openRegex.exec( html );

		if( !openMatch ){
			out += html.slice( pos );
			break;
		}

		const fullOpen = openMatch[ 0 ];
		const openIdx = openMatch.index;
		const path = openMatch[ 1 ];

		out += html.slice( pos, openIdx );

		const innerStart = openIdx + fullOpen.length;
		const openTag = `<!--loop:${path}-->`;
		const closeTag = `<!--/loop:${path}-->`;

		let depth = 1;
		let scan = innerStart;
		let innerEnd = -1;

		while( depth > 0 && scan < len ){

			const nextOpen = html.indexOf( openTag, scan );
			const nextClose = html.indexOf( closeTag, scan );

			if( nextClose === -1 ){
				break;
			}

			if( nextOpen !== -1 && nextOpen < nextClose ){
				depth++;
				scan = nextOpen + openTag.length;
			} else {
				depth--;
				if( depth === 0 ){
					innerEnd = nextClose;
				}
				scan = nextClose + closeTag.length;
			}

		}

		if( innerEnd === -1 ){
			out += html.slice( openIdx );
			break;
		}

		const innerTpl = html.slice( innerStart, innerEnd );
		out += executeLoop( path, innerTpl, data );
		pos = innerEnd + closeTag.length;

	}

	return out;

}

function executeLoop( path, innerTpl, data ){

	let rows = resolvePath( data, path );
	if( !rows ){
		return '';
	}

	if( typeof rows === 'object' && !Array.isArray( rows ) && !( rows instanceof Date ) ){
		rows = Object.entries( rows ).map( ( [ k, v ] ) => ( { key: k, val: v } ) );
	}

	if( !Array.isArray( rows ) ){
		return '';
	}

	let out = '';
	for( let i = 0; i < rows.length; i++ ){

		const rawRow = rows[ i ];
		const isPlainObj = typeof rawRow === 'object' && rawRow !== null && !( rawRow instanceof Date );
		const row = isPlainObj ? { ...rawRow } : { value: rawRow };

		row.__nn = i + 1;
		row.__parent = data;

		let chunk = processLoops( innerTpl, row );
		chunk = processConditions( chunk, row );
		out += processVariables( chunk, row );

	}

	return out;

}

function processConditions( html, data ){

	const pattern = /<!--(if|else if):([!\w]+)\((.*?)\)-->|<!--(else)-->|<!--(\/if)-->/g;
	const tokens = [];
	let m;

	while( ( m = pattern.exec( html ) ) !== null ){
		const elseMark = m[ 4 ] || '';
		tokens.push( {
			index: m.index,
			length: m[ 0 ].length,
			type: m[ 1 ] ? m[ 1 ] : ( elseMark ? 'else' : '/if' ),
			method: m[ 2 ] || '',
			argsRaw: m[ 3 ] || ''
		} );
	}

	if( !tokens.length ){
		return html;
	}

	let pos = 0;

	const renderRange = ( startIdx, endIdx ) => {

		let out = '';
		let cursor = startIdx;

		while( cursor < endIdx ){

			const tok = tokens[ cursor ];
			if( tok.type === 'if' ){

				let depth = 1;
				let scan = cursor + 1;
				const branches = [ { tok, start: tok.index + tok.length } ];
				let closeTok = null;

				while( scan < endIdx && depth > 0 ){
					const cur = tokens[ scan ];
					if( cur.type === 'if' ){
						depth++;
					} else if( cur.type === '/if' ){
						depth--;
						if( depth === 0 ){
							closeTok = cur;
						}
					} else if( depth === 1 && ( cur.type === 'else if' || cur.type === 'else' ) ){
						branches[ branches.length - 1 ].end = cur.index;
						branches.push( { tok: cur, start: cur.index + cur.length } );
					}
					scan++;
				}

				if( !closeTok ){
					break;
				}
				branches[ branches.length - 1 ].end = closeTok.index;

				if( pos < tok.index ){
					out += html.slice( pos, tok.index );
				}

				let matched = false;
				for( const br of branches ){
					const ok = ( br.tok.type === 'else' )
						? true
						: checkCondition( br.tok.method, parseArgs( br.tok.argsRaw, data ) );

					if( ok && !matched ){
						matched = true;
						const savedPos = pos;
						pos = br.start;
						out += renderRange( cursor + 1, scan - 1 );
						if( pos < br.end ){
							out += html.slice( pos, br.end );
						}
						pos = savedPos;
					}
				}

				pos = closeTok.index + closeTok.length;
				cursor = scan;

			} else {
				cursor++;
			}

		}

		return out;

	};

	let result = renderRange( 0, tokens.length );
	if( pos < html.length ){
		result += html.slice( pos );
	}

	return result;

}

function processVariables( html, data ){

	return html.replace( /\{\{\{([\w.]+)\}\}\}|\{\{([\w.]+)(\|[^}]*)?\}\}/g, ( _, rawPath, varPath, varPipe ) => {

		if( rawPath ){
			const val = resolvePath( data, rawPath );
			if( val === null || val === undefined || ( typeof val === 'object' && !( val instanceof Date ) ) ){
				return '';
			}
			return String( val );
		}

		let val = resolvePath( data, varPath );
		if( typeof val === 'object' && val !== null && !( val instanceof Date ) ){
			val = '';
		}

		const pipe = varPipe ? varPipe.slice( 1 ) : '';
		const isHtml = pipe.toLowerCase().startsWith( 'html' );
		let display = ( val !== null && val !== undefined ) ? val : '';

		if( !isHtml ){
			display = escapeHtml( display );
		}

		if( pipe !== '' ){
			const colonIdx = pipe.indexOf( ':' );
			const cmd = colonIdx !== -1 ? pipe.substring( 0, colonIdx ) : pipe;
			const prms = colonIdx !== -1 ? pipe.substring( colonIdx + 1 ) : '';
			display = applyModifier( display, cmd, prms );
		}

		return String( display );

	} );

}

function resolvePath( data, path ){

	let cur = data;
	for( const key of path.split( '.' ) ){
		if( cur === null || cur === undefined || typeof cur !== 'object' || !( key in cur ) ){
			return null;
		}
		cur = cur[ key ];
	}
	return cur;

}

function parseArgs( argsString, data ){

	if( argsString.trim() === '' ){
		return [];
	}

	const qDouble = String.fromCharCode( 34 );
	const qSingle = String.fromCharCode( 39 );
	const trimRegex = new RegExp( `^[${qDouble}${qSingle}]+|[${qDouble}${qSingle}]+$`, 'g' );

	return argsString.split( ',' ).map( raw => {

		const arg = raw.trim();
		const firstChar = arg.charAt( 0 );
		const varMatch = arg.match( /^\{\{(.*)\}\}$/ );

		if( varMatch ){
			return resolvePath( data, varMatch[ 1 ].trim() );
		}

		if( firstChar !== qSingle && firstChar !== qDouble && /^[a-zA-Z_$][\w.$]*$/.test( arg ) ){
			if( arg === 'true' ) return true;
			if( arg === 'false' ) return false;
			return resolvePath( data, arg );
		}

		return arg.replace( trimRegex, '' );

	} );

}

function checkCondition( method, args ){

	const [ a0, a1, a2 ] = args;

	switch( method ){
		case 'isset':
			return a0 !== undefined && a0 !== null && a0 !== '';
		case 'equal':
			return a0 == a1;
		case 'bool':
			return Boolean( a0 );
		case '!bool':
			return !Boolean( a0 );
		case 'gt':
			return Number( a0 ) > Number( a1 );
		case 'between':
			return Number( a0 ) >= Number( a1 ) && Number( a0 ) <= Number( a2 );
		default:
			return Boolean( a0 );
	}

}

function applyModifier( value, command, params ){

	switch( command ){
		case 'bool': {
			const parts = ( params || '' ).split( ',' );
			const yes = parts[ 0 ] ? parts[ 0 ] : 'Да';
			const no = parts[ 1 ] !== undefined ? parts[ 1 ] : 'Нет';
			return value ? yes : no;
		}
		case 'number': {
			const decimals = parseInt( params, 10 ) || 0;
			return parseFloat( value || 0 ).toFixed( decimals );
		}
		case 'date': {
			if( !value ) return '-';
			const d = ( value instanceof Date ) ? value : new Date( isNaN( Number( value ) ) ? value : Number( value ) * 1000 );
			if( isNaN( d.getTime() ) ) return String( value );

			const map = {
				'ГГГГ': d.getFullYear(),
				'ГГ': String( d.getFullYear() ).slice( -2 ),
				'ММ': String( d.getMonth() + 1 ).padStart( 2, '0' ),
				'ДД': String( d.getDate() ).padStart( 2, '0' ),
				'чч': String( d.getHours() ).padStart( 2, '0' ),
				'мм': String( d.getMinutes() ).padStart( 2, '0' ),
				'сс': String( d.getSeconds() ).padStart( 2, '0' )
			};

			let result = params || 'ДД.ММ.ГГГГ';
			for( const key of [ 'ГГГГ', 'ГГ', 'ММ', 'ДД', 'чч', 'мм', 'сс' ] ){
				result = result.replaceAll( key, map[ key ] );
			}
			return result;
		}
		case 'default':
			return ( value !== '' && value !== null && value !== undefined && value !== false ) ? value : params;
		default:
			return value;
	}

}

function escapeHtml( text ){

	if( typeof text !== 'string' ) return text;

	const map = {
		'&': '&amp;',
		'<': '&lt;',
		'>': '&gt;',
		'"': '&quot;',
		"'": '&#039;'
	};

	return text.replace( /[&<>"']/g, m => map[ m ] );

}

function minifyHtml( html ){

	const stash = [];
	let res = html.replace( /<(pre|code|textarea|script)[\s\S]*?<\/\1>/gi, match => {
		const placeholder = `___frozen_${stash.length}___`;
		stash.push( match );
		return placeholder;
	} );

	res = res.replace( /\s{2,}/g, ' ' ).replace( /> </g, '><' ).replace( /[\r\n]/g, '' ).trim();

	stash.forEach( ( content, i ) => {
		res = res.replace( `___frozen_${i}___`, content );
	} );

	return res;

}




export { renderTemplate };

export default renderTemplate;






/* Описание, Примеры, Examples

	=============================================================================
	BOBBER TEMPLATE ENGINE (Template.php / template.js)
	Изоморфный шаблонизатор для PHP 5.6 (SSR) и браузера / Node.js (Offline).
	Синтаксис шаблонов (_.html) и структура данных (_.json) на 100% идентичны.
	=============================================================================

	Вызов в PHP:
		$html = \Bobber\Shell\Template::render($templateString, $data, ['minify' => false]);

	Вызов в JS:
		import { renderTemplate } from '/lib/bobber/utils/template.js';
		const html = renderTemplate(templateString, data, { minify: false });


	=============================================================================
	1. ВЫВОД ПЕРЕМЕННЫХ И МОДИФИКАТОРЫ
	=============================================================================

	{{title}}						-> Вывод значения с автоматическим HTML-экранированием (защита от XSS).
	{{user.profile.name}}			-> Доступ к вложенным полям через точку. Если пути нет — вернёт пустую строку.
	{{{svgIcon}}}					-> Вывод сырого HTML без экранирования (тройные скобки).
	{{svgIcon|html}}				-> То же самое, что тройные скобки — вывод без экранирования через модификатор.

	Встроенные модификаторы (указываются через символ | ):

	{{email|default:Не указан}}		-> Если значение пустое ('', null, false) — подставит значение по умолчанию.
	{{price|number:2}}				-> Форматирование числа с заданным количеством знаков после точки (120.50).
	{{isActive|bool:Активен,Бан}}	-> Преобразует истину/ложь в текст. По умолчанию: Да / Нет.
	{{createdAt|date:ДД.ММ.ГГГГ}}	-> Форматирование даты (ISO-строка, timestamp или Date).
									   Доступные токены: ГГГГ, ГГ, ММ, ДД, чч, мм, сс.
									   Пример: {{createdAt|date:ГГГГ.ММ.ДД чч:мм:сс}}


	=============================================================================
	2. УСЛОВНЫЕ КОНСТРУКЦИИ (IF / ELSE IF / ELSE)
	=============================================================================

	Поддерживают любую глубину вложенности. Аргументы в скобках можно передавать
	как в фигурных скобках {{path}}, так и напрямую именем пути (path) или литералом.

	<!--if:bool({{isNew}})-->
		<span class="badge">Новинка</span>
	<!--else if:equal({{status}}, 'archive')-->
		<span class="badge">Архив</span>
	<!--else-->
		<span class="badge">Обычный</span>
	<!--/if-->

	Доступные методы проверки условий:
	- bool(a)				-> Истина, если значение приводится к true (не пусто, не 0, не false).
	- !bool(a)				-> Обратная проверка (ложь / пусто).
	- isset(a)				-> Истина, если ключ существует, не null и не пустая строка ''.
	- equal(a, b)			-> Нестрогое сравнение значений (a == b).
	- gt(a, b)				-> Числовое сравнение больше: Number(a) > Number(b).
	- between(v, min, max)	-> Проверка диапазона: v >= min && v <= max.


	=============================================================================
	3. ЦИКЛЫ (LOOP) И СИСТЕМНЫЕ ПЕРЕМЕННЫЕ
	=============================================================================

	Перебирает массивы и ассоциативные объекты. Поддерживает вложенные циклы.

	<!--loop:sections-->
		<section>
			<h2>{{__nn}}. {{title}}</h2>
			<p>Раздел: {{__parent.meta.title}}</p>
		</section>
	<!--/loop:sections-->

	Особенности работы цикла:
	- Если элемент массива — объект/ассоциативный массив, его поля доступны напрямую ({{title}}).
	- Если элемент массива — примитив (строка, число), он оборачивается в поле {{value}}.
	- Если передать ассоциативный массив/объект, он преобразуется в пары {{key}} и {{val}}.
	- Системные переменные внутри каждой итерации:
	  {{__nn}}		-> Порядковый номер элемента, начиная с 1.
	  {{__parent}}	-> Ссылка на объект данных родительского уровня (например, {{__parent.secret}}).


	=============================================================================
	4. ПРИМЕР КОМПЛЕКТНЫХ ДАННЫХ (_.json) И ШАБЛОНА (_.html)
	=============================================================================

	Данные (_.json):
	{
		"sectionTitle": "Каталог",
		"items": [
			{ "title": "Карандаши", "price": 14, "inStock": true, "props": { "Цвет": "Красный", "Размер": 12 } },
			{ "title": "Блокнот", "price": 245.5, "inStock": false, "props": { "Страниц": 96 } }
		],
		"tags": ["Офис", "Школа"]
	}

	Шаблон (_.html):
	<h1>{{sectionTitle}}</h1>
	<ul>
		<!--loop:items-->
			<li>
				<b>{{__nn}}. {{title}}</b> — {{price|number:2}} руб.
				<!--if:bool({{inStock}})-->
					<span>(В наличии в разделе «{{__parent.sectionTitle}}»)</span>
				<!--else-->
					<span>(Нет в наличии)</span>
				<!--/if-->
				<div>
					<!--loop:props-->
						<small>{{key}}: {{val}}</small>
					<!--/loop:props-->
				</div>
			</li>
		<!--/loop:items-->
	</ul>
	<div>
		<!--loop:tags-->
			<span>#{{value}}</span>
		<!--/loop:tags-->
	</div>

*/
