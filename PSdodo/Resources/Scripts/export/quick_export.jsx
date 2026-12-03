#target photoshop
// 快速导出当前文档（ExtendScript 兼容版，对齐 quick_export.psjs）
// 明确同步保存整张画布副本，不使用会拆画板或提前返回的后台 Export As。
// 占位符: {{EXPORT_PATH}} {{FORMAT}} {{QUALITY}}
function quickExport() {
    var exportPath = '{{EXPORT_PATH}}';
    var format = '{{FORMAT}}'.toLowerCase();
    var quality = {{QUALITY}};
    try {
        if (app.documents.length === 0) {
            return '{"success":false,"error":"没有打开的文档"}';
        }
        var doc = app.activeDocument;
        var sourceDocument = psxGetExportSource(doc);
        var stem = psxSafeName(doc.name.replace(/\.[^\.]+$/, ''), 'export');
        var fileName = stem + '.' + format;
        var outFile = new File(exportPath + fileName);
        if (outFile.exists && !outFile.remove()) {
            throw new Error('无法覆盖临时导出文件: ' + outFile.fsName);
        }
        psxSaveCopy(doc, outFile, format, quality);
        if (!outFile.exists) {
            throw new Error('Photoshop 未生成目标图片');
        }
        return '{"success":true,"count":1,"files":' + psxJsonStringArray([fileName]) +
            ',"sourceDocument":' + psxSerializeSourceDoc(sourceDocument) + '}';
    } catch (e) {
        return '{"success":false,"count":0,"error":' + psxJsonStr(String(e)) + '}';
    }
}
__psx_result = quickExport();
