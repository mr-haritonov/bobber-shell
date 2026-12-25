<?php

namespace Bobber\Shell;

class Template{

	public static function render($html, array $data = [], array $options = []){

		$depth = isset($options['_depth']) ? (int) $options['_depth'] : 0;
		$result = self::processParts($html, $data, $depth);
		$result = self::processLoops($result, $data);
		$result = self::processConditions($result, $data);
		$result = self::processVariables($result, $data);

		if (!empty($options['minify'])){
			$result = self::minifyHtml($result);
		}

		return $result;

	}

	private static function processParts($html, array $data, $depth = 0){

		if ($depth > 10 || strpos($html, '<!--part:') === false){
			return $html;
		}

		return preg_replace_callback('/<!--part:([^{}]+|\{\{[\w.]+\}\}|[\w.\/-]*\{\{[\w.]+\}\}[\w.\/-]*)-->/', function ($m) use ($data, $depth){

			$rawTarget = trim($m[1]);

			$relPath = preg_replace_callback('/\{\{([\w.]+)\}\}/', function ($vm) use ($data){
				$val = self::resolvePath($data, $vm[1]);
				return ($val === null || is_array($val)) ? '' : (string) $val;
			}, $rawTarget);

			$relPath = trim($relPath);
			if ($relPath === '' || substr($relPath, 0, 1) !== '/' || strpos($relPath, '..') !== false){
				return '';
			}

			$fullPath = defined('PUBLIC_ROOT') ? PUBLIC_ROOT . $relPath : $relPath;
			if (!is_file($fullPath)){
				return '';
			}

			$partHtml = file_get_contents($fullPath);
			if ($partHtml === false || $partHtml === ''){
				return '';
			}

			return self::render($partHtml, $data, ['_depth' => $depth + 1]);

		}, $html);

	}

	private static function resolvePartPath($target){

		$clean = trim((string) $target);
		if ($clean === '' || strpos($clean, '..') !== false){
			return '';
		}

		if (substr($clean, 0, 1) !== '/'){
			$clean = '/stc/layout/' . $clean;
		}

		if (substr($clean, -5) !== '.html'){
			$clean .= '.html';
		}

		return $clean;

	}

	private static function processLoops($html, array $data){

		$out = '';
		$pos = 0;
		$len = strlen($html);

		while ($pos < $len){

			if (!preg_match('/<!--loop:([\w.]+)-->/', $html, $openMatch, PREG_OFFSET_CAPTURE, $pos)){
				$out .= substr($html, $pos);
				break;
			}

			$fullOpen = $openMatch[0][0];
			$openIdx = $openMatch[0][1];
			$path = $openMatch[1][0];

			$out .= substr($html, $pos, $openIdx - $pos);
			$innerStart = $openIdx + strlen($fullOpen);
			$openTag = "<!--loop:{$path}-->";
			$closeTag = "<!--/loop:{$path}-->";

			$depth = 1;
			$scan = $innerStart;
			$innerEnd = -1;

			while ($depth > 0 && $scan < $len){

				$nextOpen = strpos($html, $openTag, $scan);
				$nextClose = strpos($html, $closeTag, $scan);

				if ($nextClose === false){
					break;
				}

				if ($nextOpen !== false && $nextOpen < $nextClose){
					$depth++;
					$scan = $nextOpen + strlen($openTag);
				} else {
					$depth--;
					if ($depth === 0){
						$innerEnd = $nextClose;
					}
					$scan = $nextClose + strlen($closeTag);
				}

			}

			if ($innerEnd === -1){
				$out .= substr($html, $openIdx);
				break;
			}

			$innerTpl = substr($html, $innerStart, $innerEnd - $innerStart);
			$out .= self::executeLoop($path, $innerTpl, $data);
			$pos = $innerEnd + strlen($closeTag);

		}

		return $out;

	}

	private static function executeLoop($path, $innerTpl, array $data){

		$rows = self::resolvePath($data, $path);

		if(!$rows || !is_array($rows)){
			return '';
		}

		$isList = (array_keys($rows) === range(0, count($rows) - 1));
		
		if (!$isList){
			$mapped = [];
			foreach ($rows as $k => $v){
				$mapped[] = ['key' => $k, 'val' => $v];
			}
			$rows = $mapped;
		}

		$out = '';
		foreach ($rows as $i => $rawRow){

			$row = is_array($rawRow) ? $rawRow : ['value' => $rawRow];
			$row['__nn'] = $i + 1;
			$row['__parent'] = $data;

			$chunk = self::processLoops($innerTpl, $row);
			$chunk = self::processConditions($chunk, $row);
			$out .= self::processVariables($chunk, $row);

		}

		return $out;

	}

	private static function processConditions($html, array $data){

		$pattern = '/<!--(if|else if):([!\w]+)\((.*?)\)-->|<!--(else)-->|<!--(\/if)-->/';
		if (!preg_match_all($pattern, $html, $matches, PREG_OFFSET_CAPTURE | PREG_SET_ORDER)){
			return $html;
		}

		$tokens = [];
		foreach ($matches as $m){
			$elseMark = isset($m[4][0]) ? $m[4][0] : '';
			$tokens[] = [
				'index'   => $m[0][1],
				'length'  => strlen($m[0][0]),
				'type'    => ($m[1][0] !== '') ? $m[1][0] : ($elseMark !== '' ? 'else' : '/if'),
				'method'  => isset($m[2][0]) ? $m[2][0] : '',
				'argsRaw' => isset($m[3][0]) ? $m[3][0] : '',
			];
		}

		$pos = 0;
		$renderRange = function ($startIdx, $endIdx) use (&$renderRange, &$pos, $tokens, $html, $data){

			$out = '';
			$cursor = $startIdx;

			while ($cursor < $endIdx){

				$tok = $tokens[$cursor];
				if ($tok['type'] === 'if'){

					$depth = 1;
					$scan = $cursor + 1;
					$branches = [['tok' => $tok, 'start' => $tok['index'] + $tok['length']]];
					$closeTok = null;

					while ($scan < $endIdx && $depth > 0){
						$cur = $tokens[$scan];
						if ($cur['type'] === 'if'){
							$depth++;
						} elseif ($cur['type'] === '/if'){
							$depth--;
							if ($depth === 0){
								$closeTok = $cur;
							}
						} elseif ($depth === 1 && ($cur['type'] === 'else if' || $cur['type'] === 'else')){
							$branches[count($branches) - 1]['end'] = $cur['index'];
							$branches[] = ['tok' => $cur, 'start' => $cur['index'] + $cur['length']];
						}
						$scan++;
					}

					if (!$closeTok){
						break;
					}
					$branches[count($branches) - 1]['end'] = $closeTok['index'];

					if ($pos < $tok['index']){
						$out .= substr($html, $pos, $tok['index'] - $pos);
					}

					$matched = false;
					foreach ($branches as $br){
						$ok = ($br['tok']['type'] === 'else')
							? true
							: self::checkCondition($br['tok']['method'], self::parseArgs($br['tok']['argsRaw'], $data));

						if ($ok && !$matched){
							$matched = true;
							$savedPos = $pos;
							$pos = $br['start'];
							$out .= $renderRange($cursor + 1, $scan - 1);
							if ($pos < $br['end']){
								$out .= substr($html, $pos, $br['end'] - $pos);
							}
							$pos = $savedPos;
						}
					}

					$pos = $closeTok['index'] + $closeTok['length'];
					$cursor = $scan;

				} else {
					$cursor++;
				}

			}

			return $out;

		};

		$result = $renderRange(0, count($tokens));
		if ($pos < strlen($html)){
			$result .= substr($html, $pos);
		}

		return $result;

	}

	private static function processVariables($html, array $data){

		return preg_replace_callback('/\{\{\{([\w.]+)\}\}\}|\{\{([\w.]+)(\|[^}]*)?\}\}/', function ($m) use ($data){

			if (!empty($m[1])){
				$val = self::resolvePath($data, $m[1]);
				return ($val === null || is_array($val)) ? '' : (string) $val;
			}

			$val = self::resolvePath($data, $m[2]);
			if (is_array($val)){
				$val = '';
			}

			$pipe = isset($m[3]) ? substr($m[3], 1) : '';
			$isHtml = stripos($pipe, 'html') === 0;
			$display = ($val !== null) ? $val : '';

			if (!$isHtml){
				$display = htmlspecialchars((string) $display, ENT_QUOTES | ENT_HTML5, 'UTF-8');
			}

			if ($pipe !== ''){
				$colonIdx = strpos($pipe, ':');
				$cmd = $colonIdx !== false ? substr($pipe, 0, $colonIdx) : $pipe;
				$prms = $colonIdx !== false ? substr($pipe, $colonIdx + 1) : '';
				$display = self::applyModifier($display, $cmd, $prms);
			}

			return (string) $display;

		}, $html);

	}

	private static function resolvePath(array $data, $path){

		$cur = $data;
		foreach (explode('.', $path) as $key){
			if (!is_array($cur) || !array_key_exists($key, $cur)){
				return null;
			}
			$cur = $cur[$key];
		}
		return $cur;

	}

	private static function parseArgs($argsString, array $data){

		if (trim($argsString) === ''){
			return [];
		}

		$quoteChars = chr(34) . chr(39);
		$out = [];

		foreach (explode(',', $argsString) as $raw){
			$arg = trim($raw);
			$firstChar = substr($arg, 0, 1);

			if (preg_match('/^\{\{(.*)\}\}$/', $arg, $vm)){
				$out[] = self::resolvePath($data, trim($vm[1]));
			} 

			else if ($firstChar !== chr(39) && $firstChar !== chr(34) && preg_match('/^[a-zA-Z_$][\w.$]*$/', $arg)){
				if ($arg === 'true'){
					$out[] = true;
				} elseif ($arg === 'false'){
					$out[] = false;
				} else {
					$out[] = self::resolvePath($data, $arg);
				}

			}

			else {
				$out[] = trim($arg, $quoteChars);
			}

		}

		return $out;

	}

	private static function checkCondition($method, array $args){

		$a0 = isset($args[0]) ? $args[0] : null;
		$a1 = isset($args[1]) ? $args[1] : null;
		$a2 = isset($args[2]) ? $args[2] : null;

		switch ($method){
			case 'isset':
				return $a0 !== null && $a0 !== '';
			case 'equal':
				return $a0 == $a1;
			case 'bool':
				return (bool) $a0;
			case '!bool':
				return !(bool) $a0;
			case 'gt':
				return (float) $a0 > (float) $a1;
			case 'between':
				return (float) $a0 >= (float) $a1 && (float) $a0 <= (float) $a2;
			default:
				return (bool) $a0;
		}

	}

	private static function applyModifier($value, $command, $params){

		switch ($command){
			case 'bool':
				$parts = explode(',', $params);
				$yes = (isset($parts[0]) && $parts[0] !== '') ? $parts[0] : 'Да';
				$no = isset($parts[1]) ? $parts[1] : 'Нет';
				return $value ? $yes : $no;
			case 'number':
				return number_format((float) ($value ? $value : 0), (int) $params, '.', '');
			case 'date':
				if (!$value){
					return '-';
				}
				$ts = is_numeric($value) ? (int) $value : strtotime((string) $value);
				if ($ts === false){
					return (string) $value;
				}
				$map = [
					'ГГГГ' => date('Y', $ts),
					'ГГ'   => date('y', $ts),
					'ММ'   => date('m', $ts),
					'ДД'   => date('d', $ts),
					'чч'   => date('H', $ts),
					'мм'   => date('i', $ts),
					'сс'   => date('s', $ts),
				];
				$res = $params !== '' ? $params : 'ДД.ММ.ГГГГ';
				return str_replace(array_keys($map), array_values($map), $res);
			case 'default':
				return ($value !== '' && $value !== null && $value !== false) ? $value : $params;
			default:
				return $value;
		}

	}

	private static function minifyHtml($html){

		$stash = [];

		$res = preg_replace_callback('/<(pre|code|textarea|script)[\s\S]*?<\/\1>/i', function ($m) use (&$stash){
			$key = '___frozen_' . count($stash) . '___';
			$stash[$key] = $m[0];
			return $key;
		}, $html);

		$res = trim(str_replace(["\r", "\n"], '', preg_replace(['/\s{2,}/', '/> </'], [' ', '><'], $res)));

		return strtr($res, $stash);

	}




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

}