#target photoshop
// 原生用户切片导出（ExtendScript 兼容版，对齐 native_slices.psjs）
// 读取 Photoshop 原生用户切片及基于图层的切片，按边界在单一临时合并副本上逐片裁剪并保存。
// 占位符: {{EXPORT_PATH}} {{FORMAT}} {{QUALITY}} {{RENAME}} {{FILE_NAME}}
function exportSlices() {
    var exportPath = '{{EXPORT_PATH}}';
    var format = '{{FORMAT}}'.toLowerCase();
    var quality = {{QUALITY}};
    var rename = {{RENAME}};
    var fileName = '{{FILE_NAME}}';

    function readNativeSlices() {
        var docRef = new ActionReference();
        docRef.putProperty(charIDToTypeID('Prpr'), stringIDToTypeID('slices'));
        docRef.putEnumerated(charIDToTypeID('Dcmn'), charIDToTypeID('Ordn'), charIDToTypeID('Trgt'));
        var docDesc = executeActionGet(docRef);
        var slicesKey = stringIDToTypeID('slices');
        if (!docDesc.hasKey(slicesKey)) return [];

        var container = docDesc.getObjectValue(slicesKey);
        if (!container.hasKey(slicesKey)) return [];
        var list = container.getList(slicesKey);

        var originKey = stringIDToTypeID('origin');
        var typeKey = stringIDToTypeID('type');
        var boundsKey = stringIDToTypeID('bounds');
        var sliceIdKey = stringIDToTypeID('sliceID');
        var nameKey = stringIDToTypeID('name');
        var leftKey = charIDToTypeID('Left');
        var topKey = charIDToTypeID('Top ');
        var rightKey = charIDToTypeID('Rght');
        var bottomKey = charIDToTypeID('Btom');

        var slices = [];
        for (var i = 0; i < list.count; i++) {
            var item = list.getObjectValue(i);
            if (!item.hasKey(originKey) || !item.hasKey(boundsKey)) continue;
            var originVal = typeIDToStringID(item.getEnumerationValue(originKey));
            if (originVal !== 'userGenerated' && originVal !== 'layerGenerated') continue;
            if (item.hasKey(typeKey)) {
                var typeVal = typeIDToStringID(item.getEnumerationValue(typeKey));
                if (typeVal && typeVal !== 'image') continue;
            }
            var b = item.getObjectValue(boundsKey);
            var left = b.getInteger(leftKey);
            var top = b.getInteger(topKey);
            var right = b.getInteger(rightKey);
            var bottom = b.getInteger(bottomKey);
            if (!(right > left && bottom > top)) continue;

            var sliceId = item.hasKey(sliceIdKey) ? item.getInteger(sliceIdKey) : i;
            var sliceName = '';
            if (item.hasKey(nameKey)) {
                try { sliceName = String(item.getString(nameKey) || ''); } catch (eNm) {}
            }
            slices.push({
                id: sliceId,
                name: sliceName,
                left: left,
                top: top,
                right: right,
                bottom: bottom
            });
        }

        slices.sort(function (a, b) {
            if (a.top !== b.top) return a.top - b.top;
            if (a.left !== b.left) return a.left - b.left;
            return a.id - b.id;
        });
        return slices;
    }

    var oldUnits = app.preferences.rulerUnits;
    var copy = null;
    var source = null;
    try {
        if (app.documents.length === 0) {
            return '{"success":false,"count":0,"error":"没有打开的文档"}';
        }
        source = app.activeDocument;
        var sourceDocument = psxGetExportSource(source);
        var slices = readNativeSlices();
        if (slices.length === 0) {
            return '{"success":false,"count":0,"error":"没有可导出的原生用户切片，请先用 Photoshop 切片工具或“基于参考线新建切片”划分切片"}';
        }

        app.preferences.rulerUnits = Units.PIXELS;
        copy = source.duplicate('PSexp slices', true);
        var initialState = copy.activeHistoryState;
        var canvasWidth = Math.round(copy.width.as('px'));
        var canvasHeight = Math.round(copy.height.as('px'));

        var trimmedPrefix = psxTrim(fileName);
        var prefix = trimmedPrefix ? (psxSafeName(trimmedPrefix, 'slice') + '_') : '';

        var exportedFiles = [];
        var exportedLower = {};
        for (var idx = 0; idx < slices.length; idx++) {
            var sl = slices[idx];
            if (Math.round(copy.width.as('px')) !== canvasWidth ||
                Math.round(copy.height.as('px')) !== canvasHeight) {
                throw new Error('临时画布未恢复到完整尺寸，已停止导出以避免后续切片错位');
            }

            var stem = prefix + (sl.name ? psxSafeName(sl.name, 'slice') : psxPad2(idx + 1));
            var name = stem + '.' + format;
            var outFile = new File(exportPath + name);
            if (rename) {
                var suffix = 1;
                while (outFile.exists) {
                    name = stem + '_' + suffix + '.' + format;
                    outFile = new File(exportPath + name);
                    suffix++;
                }
            } else if (outFile.exists && !outFile.remove()) {
                throw new Error('无法覆盖同名文件: ' + outFile.fsName);
            }

            try {
                copy.crop([
                    UnitValue(sl.left, 'px'),
                    UnitValue(sl.top, 'px'),
                    UnitValue(sl.right, 'px'),
                    UnitValue(sl.bottom, 'px')
                ]);
                psxSaveCopy(copy, outFile, format, quality);
                var key = name.toLowerCase();
                if (!exportedLower[key]) {
                    exportedLower[key] = true;
                    exportedFiles.push(name);
                }
            } finally {
                copy.activeHistoryState = initialState;
            }
        }

        return '{"success":true,"count":' + exportedFiles.length +
            ',"files":' + psxJsonStringArray(exportedFiles) +
            ',"sourceDocument":' + psxSerializeSourceDoc(sourceDocument) + '}';
    } catch (e) {
        return '{"success":false,"count":0,"error":' + psxJsonStr(String(e)) + '}';
    } finally {
        if (copy) {
            try { copy.close(SaveOptions.DONOTSAVECHANGES); } catch (eClose) {}
        }
        if (source) {
            try { app.activeDocument = source; } catch (eSwitch) {}
        }
        try { app.preferences.rulerUnits = oldUnits; } catch (eUnit) {}
    }
}
__psx_result = exportSlices();
