// CR10 – client-side replacement for cr10.py CGI
// Data columns:
//   radiation_avg.csv : (index), date, alt, lat, count, counter
//   LSradiation.csv   : time, FD

(function () {
    var aircraftData = null;  // { dates: Date[], c: number[] }
    var groundData   = null;  // { dates: Date[], fd: number[] }

    var NORMALIZE = 3.1 / 100;  // same as Python: df2['c'] = df2['count'] / (3.1/100)
    var C_MAX = 110;

    // ------------------------------------------------------------------ utils

    function setStatus(msg) {
        document.getElementById('status').textContent = msg;
    }

    function parseCSVRows(text) {
        var lines = text.split('\n');
        var header = lines[0].split(',');
        var rows = [];
        for (var i = 1; i < lines.length; i++) {
            var line = lines[i].trim();
            if (!line) continue;
            var cols = line.split(',');
            var row = {};
            for (var j = 0; j < header.length; j++) {
                row[header[j].trim()] = cols[j] ? cols[j].trim() : '';
            }
            rows.push(row);
        }
        return rows;
    }

    function fetchCSV(url) {
        return fetch(url).then(function (r) {
            if (!r.ok) throw new Error('Failed to load ' + url);
            return r.text();
        });
    }

    // ------------------------------------------------------------------ load

    function loadData() {
        if (aircraftData && groundData) return Promise.resolve();

        setStatus('Loading data…');
        return Promise.all([
            fetchCSV('data/radiation_avg.csv'),
            fetchCSV('data/LSradiation.csv')
        ]).then(function (results) {
            var rows2 = parseCSVRows(results[0]);
            var dates2 = [], c2 = [];
            rows2.forEach(function (r) {
                var val = parseFloat(r['count']) / NORMALIZE;
                if (val >= C_MAX) return;
                dates2.push(new Date(r['date']));
                c2.push(val);
            });
            aircraftData = { dates: dates2, c: c2 };

            var rows3 = parseCSVRows(results[1]);
            var dates3 = [], fd3 = [];
            rows3.forEach(function (r) {
                dates3.push(new Date(r['time']));
                fd3.push(parseFloat(r['FD']));
            });
            groundData = { dates: dates3, fd: fd3 };

            setStatus('');
        });
    }

    // ------------------------------------------------------------------ filter

    function filterRange(dates, values, from, to) {
        var datesOut = [], valuesOut = [];
        for (var i = 0; i < dates.length; i++) {
            if (dates[i] >= from && dates[i] <= to) {
                datesOut.push(dates[i]);
                valuesOut.push(values[i]);
            }
        }
        return { dates: datesOut, values: valuesOut };
    }

    // ------------------------------------------------------------------ plot

    window.renderPlot = function () {
        var fdVal  = document.getElementById('FD').value.trim();
        var daysVal = parseInt(document.getElementById('days').value.trim(), 10);

        var center = new Date(fdVal);
        if (isNaN(center.getTime())) { setStatus('Invalid date.'); return; }
        if (isNaN(daysVal) || daysVal <= 0) { setStatus('Invalid days value.'); return; }

        var from = new Date(center.getTime() - daysVal * 86400000);
        var to   = new Date(center.getTime() + daysVal * 86400000);

        loadData().then(function () {
            var air = filterRange(aircraftData.dates, aircraftData.c, from, to);
            var gnd = filterRange(groundData.dates,   groundData.fd,  from, to);

            var traceAir = {
                x: air.dates,
                y: air.values,
                mode: 'lines+markers',
                name: 'Aircraft',
                line: { width: 1 },
                marker: { size: 4 },
                zorder: 2
            };

            var traceGnd = {
                x: gnd.dates,
                y: gnd.values,
                mode: 'lines',
                name: 'Ground',
                line: { color: 'gray', width: 1 },
                zorder: 1
            };

            var layout = {
                title: fdVal,
                xaxis: { title: 'UT' },
                yaxis: { title: '[%]' },
                shapes: [{
                    type: 'line',
                    x0: center, x1: center,
                    y0: 0, y1: 1,
                    yref: 'paper',
                    line: { color: 'purple', dash: 'dash' }
                }],
                legend: { font: { size: 10 } },
                margin: { l: 60, r: 20, t: 50, b: 60 },
                paper_bgcolor: 'rgba(255,255,255,0.85)',
                plot_bgcolor:  'rgba(255,255,255,0.85)'
            };

            Plotly.react('plot', [traceAir, traceGnd], layout, { responsive: true });
            setStatus('');
        }).catch(function (err) {
            setStatus('Error: ' + err.message);
        });
    };

    // ------------------------------------------------------------------ download

    window.downloadCSV = function () {
        var fdVal   = document.getElementById('FD').value.trim();
        var daysVal = parseInt(document.getElementById('days').value.trim(), 10);

        var center = new Date(fdVal);
        if (isNaN(center.getTime())) { setStatus('Invalid date.'); return; }

        var from = new Date(center.getTime() - daysVal * 86400000);
        var to   = new Date(center.getTime() + daysVal * 86400000);

        fetchCSV('data/preamble.txt').then(function (preamble) {
            return fetchCSV('data/radiation_avg.csv').then(function (csvText) {
                var lines    = csvText.split('\n');
                var header   = lines[0];  // original CSV header
                var selected = lines.slice(1).filter(function (line) {
                    if (!line.trim()) return false;
                    var cols = line.split(',');
                    var d = new Date(cols[1] ? cols[1].trim() : '');
                    return d >= from && d <= to;
                });

                var blob = new Blob(
                    [preamble + '\n' + selected.join('\n') + '\n'],
                    { type: 'text/csv' }
                );
                var url = URL.createObjectURL(blob);
                var a   = document.createElement('a');
                a.href     = url;
                a.download = 'cr10_selection.csv';
                a.click();
                URL.revokeObjectURL(url);
            });
        }).catch(function (err) {
            setStatus('Download error: ' + err.message);
        });
    };

    // ------------------------------------------------------------------ init

    // Render with default values on page load
    document.addEventListener('DOMContentLoaded', function () {
        renderPlot();
    });

}());
