#!/usr/bin/env perl
# Looks for secrets in the commits given as `git log` arguments, e.g.
#   perl scripts/check-secrets.pl origin/master..HEAD
# Used by .githooks/pre-push and .github/workflows/secret-scan.yml. Never prints the secret itself.
# A harmless line that is flagged can carry the comment: secret-scan:allow
use strict;
use warnings;

my @range = @ARGV or die "usage: check-secrets.pl <git log arguments>\n";

my @tokens = (
    [ 'private key'          => qr/-----BEGIN [A-Z ]*PRIVATE KEY-----/ ],
    [ 'Brevo key'            => qr/xkeysib-[\w-]{20,}/ ],
    [ 'GitHub token'         => qr/\bgh[pousr]_\w{30,}|github_pat_\w{30,}/ ],
    [ 'Aiven password'       => qr/AVNS_[\w-]{8,}/ ],
    [ 'Replicate token'      => qr/\br8_\w{20,}/ ],
    [ 'Google key'           => qr/AIza[\w-]{30,}/ ],
    [ 'Google app password'  => qr/pass\w*["']?\s*[=:]\s*["']?[a-z]{4} [a-z]{4} [a-z]{4} [a-z]{4}\b/i ],
    [ 'AWS key'              => qr/\bAKIA[A-Z0-9]{16}\b/ ],
    [ 'Paystack/Stripe key'  => qr/\b[sr]k_(?:live|test)_\w{16,}/ ],
    [ 'Fly.io token'         => qr/FlyV1 [\w+\/=,-]{20,}|\bfm2_[\w+\/=-]{20,}/ ],
    [ 'signed token'         => qr/\beyJ[\w-]{15,}\.eyJ[\w-]{15,}\.[\w-]{10,}/ ],
    [ 'password in a URL'    => qr!\b[a-z][a-z0-9+]*://[^:/\s"'\$<]+:[^@/\s"'\$<{]{4,}@[\w.-]+!i ],
);
my $name = qr/(?:password|passwd|secret|api[_.-]?key|token|private[_.-]?key|credential)/i;

# Files that hold secrets by nature. Templates (.example, .sample) are fine.
my $secret_file = qr{(?:^|/)(?:\.env(?:\.[^/]+)?|secrets?\.(?:properties|ya?ml|json)|[^/]*credentials[^/.]*(?:\.(?:json|txt|properties))?|[^/]+\.(?:pem|p12|pfx|jks|keystore|key))$}i;
my $template    = qr/\.(?:example|sample|template)$/i;
my $config      = qr/\.(?:properties|ya?ml|toml|conf|ini|xml|json|example|sample|template)$|(?:^|\/)\.env[^\/]*$|(?:^|\/)Dockerfile$/i;
my $generated   = qr/(?:^|\/)package-lock\.json$/;

my ($commit, $file, %seen, @found) = ('', '');
sub report {
    my $what = shift;
    push @found, "  $file: $what (commit " . substr($commit, 0, 8) . ')' unless $seen{"$commit $file $what"}++;
}

open(my $log, '-|', 'git', '-c', 'core.quotePath=false', 'log', '-p', '-U0', '--no-color', '--no-ext-diff',
    '--no-textconv', '--no-renames', '--diff-merges=cc', '--format=%x01%H', @range, '--') or die "git log: $!\n";
my $header = 0;
while (my $line = <$log>) {
    $line =~ s/[\r\n]+$//;
    if ($line =~ /^\x01([0-9a-f]+)$/) { ($commit, $file, $header) = ($1, '', 0); next }
    if ($line =~ /^diff /) { ($file, $header) = ('', 1); next }
    if ($header) {
        if ($line =~ m{^\+\+\+ (?:"?b/)?(.*?)"?\t?$} && $1 ne '/dev/null') {
            $file = $1;
            report('this kind of file must not be pushed') if $file =~ $secret_file && $file !~ $template;
        }
        $header = 0 if $line =~ /^@@/;
        next;
    }
    next unless $file && $line =~ /^\+/ && $file !~ $generated && $line !~ /secret-scan:allow/;
    $line =~ s/^\++//;
    for (@tokens) { report($_->[0]) if $line =~ $_->[1] }
    if ($file =~ $config) {
        # name = value. References such as ${NAME} or {{ name }} and empty values are fine.
        if ($line =~ /^[\s#\/;*-]*["']?[\w.-]*$name[\w.-]*["']?\s*[=:]\s*["']?([^\s"'#,;<>(){}\$]{8,})["']?\s*,?\s*$/) {
            report('a password, key or token with its value') unless $1 =~ /^(?:changeme|your[-_]|example|placeholder|x{4,}|\*{4,})/i;
        }
    }
    elsif ($line =~ /$name\w*["']?\s*[=:,]\s*["']([\w+\/=.-]{20,})["']/) {
        my $value = $1;
        report('a password, key or token with its value') if $value =~ /\d/ && $value =~ /[a-z]/i && $value !~ m{^/}; # not a URL path
    }
}
close($log) or die "Could not read the commits to check: git log failed.\n";

if (@found) {
    print STDERR "Secrets found:\n", map({ "$_\n" } @found),
        "\nTake them out of the commits themselves (git commit --amend or git rebase); a later commit\n",
        "that deletes them still publishes them. Keep values in environment variables or git-ignored files.\n";
    exit 1;
}
print "No secrets found.\n";
