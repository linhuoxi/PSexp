// Pure ES3 helpers shared by ExtendScript (.jsx) fallback scripts for Photoshop < 23.5.
// Must NOT use ES6 syntax (no const/let/arrow functions/default params/Set/Map/JSON).

function psxTrim(value) {
    return String(value == null ? '' : value).replace(/^\s+|\s+$/g, '');
}

function psxPad2(n) {
    return n < 10 ? '0' + n : String(n);
}

function psxJsonStr(value) {
    var s = String(value == null ? '' : value);
    var out = '"';
    for (var i = 0; i < s.length; i++) {
        var ch = s.charAt(i);
        var code = s.charCodeAt(i);
        if (ch === '\\') out += '\\\\';
        else if (ch === '"') out += '\\"';
        else if (ch === '\n') out += '\\n';
        else if (ch === '\r') out += '\\r';
        else if (ch === '\t') out += '\\t';
        else if (ch === '\b') out += '\\b';
        else if (ch === '\f') out += '\\f';
        else if (code < 0x20) {
            var hex = code.toString(16);
            while (hex.length < 4) hex = '0' + hex;
            out += '\\u' + hex;
        } else {
            out += ch;
        }
    }
    return out + '"';
}

function psxJsonStringArray(items) {
    var parts = [];
    for (var i = 0; i < items.length; i++) {
        parts.push(psxJsonStr(items[i]));
    }
    return '[' + parts.join(',') + ']';
}

function psxIsIllegalFileChar(ch, code) {
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f) ||
        code === 0x2028 || code === 0x2029 || code === 0xfffd) {
        return true;
    }
    return ch === '\\' || ch === '/' || ch === ':' || ch === '*' ||
        ch === '?' || ch === '"' || ch === '<' || ch === '>' || ch === '|';
}

function psxSafeName(value, fallback) {
    if (!fallback) fallback = '未命名';
    var text = String(value == null ? '' : value);
    var name = '';
    for (var i = 0; i < text.length; i++) {
        var code = text.charCodeAt(i);
        if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length &&
            text.charCodeAt(i + 1) >= 0xdc00 && text.charCodeAt(i + 1) <= 0xdfff) {
            name += text.charAt(i) + text.charAt(++i);
        } else {
            var ch = text.charAt(i);
            if (psxIsIllegalFileChar(ch, code) ||
                (code >= 0xd800 && code <= 0xdfff)) {
                name += '_';
            } else {
                name += ch;
            }
        }
    }
    name = psxTrim(name).replace(/[. ]+$/, '');
    if (!name) name = fallback;
    if (/^(CON|PRN|AUX|NUL|COM[1-9\u00b9\u00b2\u00b3]|LPT[1-9\u00b9\u00b2\u00b3])(?:\.|$)/i.test(name)) {
        name = '_' + name;
    }
    return name;
}

function psxCheckNativeNames(doc, layers) {
    function checkOne(value, kind) {
        var text = String(value == null ? '' : value);
        if (text === psxSafeName(text, '未命名')) return;
        var codes = [];
        for (var i = 0; i < text.length; i++) {
            var code = text.charCodeAt(i);
            var ch = text.charAt(i);
            var badSurrogate = (code >= 0xd800 && code <= 0xdfff) &&
                !(code <= 0xdbff && i + 1 < text.length && text.charCodeAt(i + 1) >= 0xdc00 && text.charCodeAt(i + 1) <= 0xdfff) &&
                !(code >= 0xdc00 && i > 0 && text.charCodeAt(i - 1) >= 0xd800 && text.charCodeAt(i - 1) <= 0xdbff);
            if (psxIsIllegalFileChar(ch, code) || badSurrogate) {
                var hex = code.toString(16).toUpperCase();
                while (hex.length < 4) hex = '0' + hex;
                codes.push('U+' + hex);
            }
        }
        throw new Error(kind + '名称 ' + psxJsonStr(text) + ' 无法安全用于 Photoshop 原生画板导出（' +
            (codes.length ? codes.join('、') : '空名称、末尾空格/句点或系统保留名称') +
            '）。请将名称改为 ' + psxJsonStr(psxSafeName(text, '未命名')) + ' 后重试；本次尚未提交后台导出。');
    }

    checkOne(doc.name, '文档');
    if (layers) {
        for (var i = 0; i < layers.length; i++) {
            var layer = layers[i];
            checkOne(layer.name, '画板/图层 ID=' + layer.id + ' 的');
        }
    }
}

function psxGetExportSource(doc) {
    var docId = 0;
    var docPath = '';
    try { docId = doc.id; } catch (e1) {}
    try { docPath = String(doc.fullName.fsName); } catch (e2) {}
    return { id: docId, path: docPath };
}

function psxSerializeSourceDoc(src) {
    return '{"id":' + (src && src.id ? src.id : 0) + ',"path":' + psxJsonStr(src ? src.path : '') + '}';
}

function psxSaveCopy(doc, outFile, format, quality) {
    var ext = String(format).toLowerCase();
    var options;
    if (ext === 'png') {
        options = new PNGSaveOptions();
    } else if (ext === 'jpg' || ext === 'jpeg') {
        options = new JPEGSaveOptions();
        var q = Math.round(12 * (quality / 100));
        if (q < 0) q = 0;
        if (q > 12) q = 12;
        options.quality = q;
    } else {
        throw new Error('不支持的导出格式: ' + format);
    }
    doc.saveAs(outFile, options, true);
}

function psxIsBackgroundLayer(layer) {
    try {
        return layer.isBackgroundLayer === true;
    } catch (e) {
        return false;
    }
}

function psxIsArtboardLayerId(layerId) {
    try {
        var ref = new ActionReference();
        ref.putProperty(charIDToTypeID('Prpr'), stringIDToTypeID('artboardEnabled'));
        ref.putIdentifier(charIDToTypeID('Lyr '), layerId);
        var desc = executeActionGet(ref);
        return desc.hasKey(stringIDToTypeID('artboardEnabled')) &&
            desc.getBoolean(stringIDToTypeID('artboardEnabled')) === true;
    } catch (e) {
        return false;
    }
}

function psxGetSelectedLayerIds() {
    var ids = [];
    var seen = {};
    function addId(id) {
        if (typeof id === 'number' && !seen[id]) {
            seen[id] = true;
            ids.push(id);
        }
    }
    try {
        var docRef = new ActionReference();
        docRef.putProperty(charIDToTypeID('Prpr'), stringIDToTypeID('targetLayersIDs'));
        docRef.putEnumerated(charIDToTypeID('Dcmn'), charIDToTypeID('Ordn'), charIDToTypeID('Trgt'));
        var docDesc = executeActionGet(docRef);
        if (docDesc.hasKey(stringIDToTypeID('targetLayersIDs'))) {
            var idList = docDesc.getList(stringIDToTypeID('targetLayersIDs'));
            for (var i = 0; i < idList.count; i++) {
                addId(idList.getReference(i).getIdentifier());
            }
            if (ids.length > 0) return ids;
        }
    } catch (e1) {}

    try {
        var docRef2 = new ActionReference();
        docRef2.putProperty(charIDToTypeID('Prpr'), stringIDToTypeID('targetLayers'));
        docRef2.putEnumerated(charIDToTypeID('Dcmn'), charIDToTypeID('Ordn'), charIDToTypeID('Trgt'));
        var docDesc2 = executeActionGet(docRef2);
        var hasBg = false;
        try { hasBg = app.activeDocument.backgroundLayer !== undefined; } catch (eBg) { hasBg = false; }
        if (docDesc2.hasKey(stringIDToTypeID('targetLayers'))) {
            var idxList = docDesc2.getList(stringIDToTypeID('targetLayers'));
            for (var j = 0; j < idxList.count; j++) {
                var itemIndex = idxList.getReference(j).getIndex() + (hasBg ? 0 : 1);
                var lRef = new ActionReference();
                lRef.putProperty(charIDToTypeID('Prpr'), stringIDToTypeID('layerID'));
                lRef.putIndex(charIDToTypeID('Lyr '), itemIndex);
                addId(executeActionGet(lRef).getInteger(stringIDToTypeID('layerID')));
            }
            if (ids.length > 0) return ids;
        }
    } catch (e2) {}

    try {
        if (app.activeDocument && app.activeDocument.activeLayer) {
            addId(app.activeDocument.activeLayer.id);
        }
    } catch (e3) {}
    return ids;
}
